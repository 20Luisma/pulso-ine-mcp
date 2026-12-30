import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findTerritorioByCode } from '../../src/domain/territorios.js';
import { createIneBaseAdrhFetcher, type AdrhFetcher } from '../../src/infrastructure/AdrhLoader.js';
import { ErrorLogger } from '../../src/infrastructure/ErrorLogger.js';
import { IneMunicipalityIndex } from '../../src/infrastructure/IneMunicipalityIndex.js';
import { extractJsonFromToolResult, IneMcpClient } from '../../src/infrastructure/IneMcpClient.js';
import {
  buildLiveIndicators,
  formatInePeriod,
  selectBestValue,
  toTvFilter,
} from '../../src/infrastructure/ineMcpParser.js';

describe('Infrastructure: IneMcpClient', () => {
  it('extrae JSON estructurado de respuestas de herramientas MCP', () => {
    expect(
      extractJsonFromToolResult({
        content: [{ type: 'text', text: '{"operations":[{"Id":353}]}' }],
      }),
    ).toEqual({ operations: [{ Id: 353 }] });

    expect(extractJsonFromToolResult(null)).toBeNull();
    expect(extractJsonFromToolResult({ content: [{ type: 'text', text: 'no-json' }] })).toBeNull();
    expect(extractJsonFromToolResult({ content: 'invalid' })).toBeNull();
  });

  it('informa el modo y transporte en healthCheck (stdio y http)', async () => {
    const logger = new ErrorLogger(() => undefined);
    const stdioClient = new IneMcpClient(
      { command: 'uvx', args: ['ine-mcp'], timeoutMs: 2000, cacheTtlSeconds: 60 },
      logger,
    );
    const httpClient = new IneMcpClient(
      {
        command: 'uvx',
        args: ['ine-mcp'],
        httpUrl: 'http://127.0.0.1:8765/mcp',
        timeoutMs: 2000,
        cacheTtlSeconds: 60,
      },
      logger,
    );

    const h1 = await stdioClient.healthCheck();
    const h2 = await httpClient.healthCheck();
    expect(h1.mode).toBe('mcp');
    expect(h1.detail).toContain('stdio');
    expect(h2.detail).toContain('Streamable HTTP');
  });

  it('degrada sin inventar cifras si el binario es-ine/mcp no existe en local', async () => {
    const logger = new ErrorLogger(() => undefined);
    const client = new IneMcpClient(
      {
        command: 'comando-inexistente-ine-mcp-xyz',
        args: [],
        timeoutMs: 1500,
        cacheTtlSeconds: 60,
      },
      logger,
    );

    const madrid = findTerritorioByCode('28079');
    expect(madrid).toBeDefined();
    if (!madrid) return;

    const dossier = await client.getDossier(madrid);
    expect(dossier.status).toBe('degraded');
    expect(dossier.indicadores).toEqual([]);
    expect(dossier.trazasMcp.length).toBeGreaterThanOrEqual(1);
    expect(dossier.trazasMcp[0]?.status).toBe('error');

    const healthAfterFail = await client.healthCheck();
    expect(healthAfterFail.ok).toBe(false);

    const missingPathClient = new IneMcpClient(
      {
        command: '/ruta/inexistente/es-ine-mcp-bin',
        args: [],
        timeoutMs: 1500,
        cacheTtlSeconds: 60,
      },
      logger,
    );
    const missingHealth = await missingPathClient.healthCheck();
    expect(missingHealth.ok).toBe(false);
  });

  it('serializa peticiones concurrentes en una sola sesión MCP stdio y refleja caída del subproceso en healthCheck', async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'pulso-single-session-'));
    const startsFile = path.join(tmpDir, 'starts.log');
    const mockScript = `
      const fs = require('node:fs');
      fs.appendFileSync(${JSON.stringify(startsFile)}, 'start\\n');
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        if (name === 'ine_select_multiple_values') {
          const payload = {
            results: [
              { table_id: '30824', group_id: '90487', values: [{ FK_Variable: 19, Id: 5381, Nombre: 'Sant Cugat del Vallès' }, { FK_Variable: 19, Id: 8019, Nombre: 'Barcelona' }] },
              { table_id: '30824', group_id: '90489', values: [{ FK_Variable: 482, Id: 284048, Nombre: 'Renta neta media por persona' }] },
            ],
          };
          setTimeout(() => {
            process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          }, 40);
          return;
        }
        if (name === 'ine_select_multiple_table_data') {
          const payload = {
            results: [
              { table_id: '30824', results: [{ Nombre: 'Renta neta media por persona', Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 25000 }] }] },
            ],
          };
          setTimeout(() => {
            process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          }, 40);
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;

    try {
      const logger = new ErrorLogger(() => undefined);
      const client = new IneMcpClient(
        {
          command: process.execPath,
          args: ['-e', mockScript],
          timeoutMs: 4000,
          cacheTtlSeconds: 60,
        },
        logger,
      );

      const santCugat = findTerritorioByCode('08205');
      const barcelona = findTerritorioByCode('08019');
      expect(santCugat).toBeDefined();
      expect(barcelona).toBeDefined();
      if (!santCugat || !barcelona) return;

      const [d1, d2] = await Promise.all([
        client.getDossier(santCugat),
        client.getDossier(barcelona),
      ]);
      expect(d1.status).toBe('ok');
      expect(d2.status).toBe('ok');
      const starts = readFileSync(startsFile, 'utf8').trim().split('\n').filter(Boolean);
      expect(starts).toHaveLength(1);
      expect((await client.healthCheck()).ok).toBe(true);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('parsea valores y observaciones reales de Step 4 y Step 5 en indicadores oficiales', () => {
    const selected = selectBestValue(
      [
        { FK_Variable: 846, Id: 330734, Nombre: 'Sant Cugat del Vallès distrito 01' },
        { FK_Variable: 19, Id: 5381, Nombre: 'Sant Cugat del Vallès' },
      ],
      'Sant Cugat del Vallès',
      19,
    );
    expect(toTvFilter(selected)).toBe('19:5381');
    expect(toTvFilter(undefined)).toBeUndefined();
    expect(formatInePeriod({ Anyo: 2026, T3_Periodo: 'A' })).toBe('2026');
    expect(formatInePeriod({ Anyo: 2025, T3_Periodo: 'T4' })).toBe('T4 2025');
    expect(formatInePeriod(undefined)).toBe('Último dato publicado');

    const santCugat = findTerritorioByCode('08205');
    expect(santCugat).toBeDefined();
    if (!santCugat) return;

    const indicadores = buildLiveIndicators(santCugat, [
      {
        table_id: '30824',
        applied_filters: ['19:5381', '482:284048'],
        source: { url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=30824' },
        results: [
          {
            Nombre: 'Sant Cugat del Vallès. Dato base. Renta neta media por persona.',
            Data: [
              { Anyo: 2024, T3_Periodo: 'A', Valor: 26306 },
              { Anyo: 2023, T3_Periodo: 'A', Valor: 24748 },
            ],
          },
          {
            Nombre: 'Sant Cugat del Vallès. Dato base. Mediana de la renta por unidad de consumo.',
            Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 33950 }],
          },
          {
            Nombre: 'Sant Cugat del Vallès. Dato base. Renta neta media por hogar.',
            Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 74200 }],
          },
        ],
      },
      {
        table_id: '29005',
        results: [
          {
            Nombre: 'Sant Cugat del Vallès. Total.',
            Data: [
              { Anyo: 2026, T3_Periodo: 'A', Valor: 98727 },
              { Anyo: 2025, T3_Periodo: 'A', Valor: 97983 },
            ],
          },
        ],
      },
      {
        table_id: '80270',
        results: [
          {
            Nombre: 'Cataluña. General. Índice.',
            Data: [{ Anyo: 2025, T3_Periodo: 'T4', Valor: 164.2 }],
          },
          {
            Nombre: 'Cataluña. General. Variación anual.',
            Data: [{ Anyo: 2025, T3_Periodo: 'T4', Valor: 8.4 }],
          },
        ],
      },
      {
        table_id: '6150',
        results: [{ Nombre: 'Barcelona. General.', Data: [{ Anyo: 2025, T3_Periodo: 'M12', Valor: 5210 }] }],
      },
      {
        table_id: '76317',
        results: [{ Nombre: 'Barcelona. Viviendas.', Data: [{ Anyo: 2026, T3_Periodo: 'M09', Valor: 4120 }] }],
      },
    ]);

    expect(indicadores.length).toBe(7);
    expect(indicadores[0]?.valor).toBe(26306);
    expect(indicadores[1]?.valor).toBe(33950);
    expect(indicadores[3]?.valor).toBe(98727);
    expect(indicadores[4]?.variacionAnualPct).toBe(8.4);
  });

  it('ejecuta el flujo MCP completo de 5 pasos y caché contra un servidor stdio simulado', async () => {
    const mockServerScript = `
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        let payload = {};
        if (name === 'ine_select_multiple_values') {
          payload = {
            results: [
              { table_id: '30824', group_id: '90487', values: [{ FK_Variable: 19, Id: 5381, Nombre: 'Sant Cugat del Vallès' }] },
              { table_id: '30824', group_id: '90489', values: [{ FK_Variable: 482, Id: 284048, Nombre: 'Renta neta media por persona' }, { FK_Variable: 482, Id: 284052, Nombre: 'Renta neta media por hogar' }] },
              { table_id: '29005', group_id: '89616', values: [{ FK_Variable: 19, Id: 5381, Nombre: 'Sant Cugat del Vallès' }] },
              { table_id: '29005', group_id: '89617', values: [{ FK_Variable: 18, Id: 451, Nombre: 'Total' }] },
              { table_id: '80270', group_id: '162331', values: [{ FK_Variable: 70, Id: 9005, Nombre: 'Cataluña' }] },
              { table_id: '80270', group_id: '162332', values: [{ FK_Variable: 345, Id: 16463, Nombre: 'General' }] },
              { table_id: '80270', group_id: '162333', values: [{ FK_Variable: 3, Id: 83, Nombre: 'Índice' }, { FK_Variable: 3, Id: 74, Nombre: 'Variación anual' }] },
              { table_id: '6150', group_id: '55163', values: [{ FK_Variable: 115, Id: 9, Nombre: 'Barcelona' }] },
              { table_id: '6150', group_id: '55164', values: [{ FK_Variable: 345, Id: 16463, Nombre: 'General' }] },
              { table_id: '76317', group_id: '156373', values: [{ FK_Variable: 240, Id: 12365, Nombre: 'Viviendas' }] },
              { table_id: '76317', group_id: '156374', values: [{ FK_Variable: 247, Id: 12417, Nombre: 'Número de hipotecas' }] },
              { table_id: '76317', group_id: '156375', values: [{ FK_Variable: 115, Id: 9, Nombre: 'Barcelona' }] },
            ],
          };
        } else if (name === 'ine_select_multiple_table_data') {
          payload = {
            results: [
              { table_id: '30824', results: [{ Nombre: 'Renta neta media por persona', Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 26306 }, { Anyo: 2023, T3_Periodo: 'A', Valor: 24748 }] }, { Nombre: 'Renta neta media por hogar', Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 74200 }] }] },
              { table_id: '29005', results: [{ Nombre: 'Población', Data: [{ Anyo: 2026, T3_Periodo: 'A', Valor: 98727 }, { Anyo: 2025, T3_Periodo: 'A', Valor: 97983 }] }] },
              { table_id: '80270', results: [{ Nombre: 'Índice', Data: [{ Anyo: 2026, T3_Periodo: 'T3', Valor: 111.7 }] }, { Nombre: 'Variación anual', Data: [{ Anyo: 2026, T3_Periodo: 'T3', Valor: 10.0 }] }] },
              { table_id: '6150', results: [{ Nombre: 'Compraventas', Data: [{ Anyo: 2026, T3_Periodo: 'M09', Valor: 5812 }, { Anyo: 2025, T3_Periodo: 'M09', Valor: 5400 }] }] },
              { table_id: '76317', results: [{ Nombre: 'Hipotecas', Data: [{ Anyo: 2026, T3_Periodo: 'M09', Valor: 6309 }, { Anyo: 2025, T3_Periodo: 'M09', Valor: 5100 }] }] },
            ],
          };
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
      });
    `;

    const logger = new ErrorLogger(() => undefined);
    const client = new IneMcpClient(
      {
        command: process.execPath,
        args: ['-e', mockServerScript],
        timeoutMs: 5000,
        cacheTtlSeconds: 300,
      },
      logger,
    );

    const santCugat = findTerritorioByCode('08205');
    expect(santCugat).toBeDefined();
    if (!santCugat) return;

    const liveDossier = await client.getDossier(santCugat);
    expect(liveDossier.status).toBe('ok');
    expect(liveDossier.indicadores.length).toBe(6);
    expect(liveDossier.trazasMcp.length).toBe(5);
    expect(liveDossier.indicadores[4]?.variacionAnualPct).toBe(7.6);
    expect(liveDossier.indicadores[5]?.variacionAnualPct).toBe(23.7);

    const cachedDossier = await client.getDossier(santCugat);
    expect(cachedDossier.trazasMcp.every((t) => t.status === 'cached')).toBe(true);
  });

  it('sirve tablas rápidas si ADRH (30824) hace timeout, mantiene lastFailure tras init y no cachea degradados', async () => {
    const mockScript = `
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        const requests = (req.params && req.params.arguments && req.params.arguments.params && req.params.arguments.params.requests) || [];
        if (name === 'ine_select_multiple_values') {
          const isAdrh = requests.some((r) => r.table_id === '30824');
          if (isAdrh) {
            return; // simula cuelgue de 30824/90487 (> timeoutMs)
          }
          const payload = {
            results: [
              { table_id: '29005', group_id: '89616', values: [{ FK_Variable: 19, Id: 1796, Nombre: "Hospitalet de Llobregat, L'" }] },
              { table_id: '29005', group_id: '89617', values: [{ FK_Variable: 18, Id: 451, Nombre: 'Total' }] },
            ],
          };
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          return;
        }
        if (name === 'ine_select_multiple_table_data') {
          const payload = {
            results: [
              { table_id: '29005', results: [{ Nombre: 'Población', Data: [{ Anyo: 2026, T3_Periodo: 'A', Valor: 298535 }] }] },
            ],
          };
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;

    const logger = new ErrorLogger(() => undefined);
    const client = new IneMcpClient(
      { command: process.execPath, args: ['-e', mockScript], timeoutMs: 250, cacheTtlSeconds: 60 },
      logger,
    );
    const hospitalet = findTerritorioByCode('08101');
    expect(hospitalet).toBeDefined();
    if (!hospitalet) return;

    const dossier = await client.getDossier(hospitalet);
    expect(dossier.status).toBe('ok');
    expect(dossier.indicadores.length).toBeGreaterThanOrEqual(1);
    expect(dossier.aviso).toContain('30824');
    expect((await client.healthCheck()).ok).toBe(true);

    // Verifica que un fallo total no se cachea y que init no limpia lastFailure
    let callCount = 0;
    const failScript = `
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        if (name === 'ine_select_multiple_values') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{"results":[]}' }] } }) + '\\n');
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;
    const failingClient = new IneMcpClient(
      {
        command: process.execPath,
        args: ['-e', failScript],
        timeoutMs: 2000,
        cacheTtlSeconds: 60,
      },
      logger,
    );
    const dFail1 = await failingClient.getDossier(hospitalet);
    expect(dFail1.status).toBe('degraded');
    expect((await failingClient.healthCheck()).ok).toBe(false);
    const dFail2 = await failingClient.getDossier(hospitalet);
    expect(dFail2.status).toBe('degraded');
    expect(dFail2.trazasMcp.some((t) => t.status === 'error')).toBe(true);
    expect(callCount).toBe(0);
  });

  it('aplica adrhTimeoutMs independiente y activa enfriamiento temporal para no repetir timeouts en 30824', async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'pulso-adrh-cooldown-'));
    const adrhLog = path.join(tmpDir, 'adrh.log');
    const mockScript = `
      const fs = require('node:fs');
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        const requests = (req.params && req.params.arguments && req.params.arguments.params && req.params.arguments.params.requests) || [];
        if (name === 'ine_select_multiple_values') {
          if (requests.some((r) => r.table_id === '30824')) {
            fs.appendFileSync(${JSON.stringify(adrhLog)}, 'adrh\\n');
            return; // cuelgue intencional de ADRH
          }
          const payload = {
            results: [
              { table_id: '29005', group_id: '89616', values: [{ FK_Variable: 19, Id: 1796, Nombre: "Hospitalet de Llobregat, L'" }, { FK_Variable: 19, Id: 2665, Nombre: 'Barcelona' }] },
              { table_id: '29005', group_id: '89617', values: [{ FK_Variable: 18, Id: 451, Nombre: 'Total' }] },
            ],
          };
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          return;
        }
        if (name === 'ine_select_multiple_table_data') {
          const payload = {
            results: [
              { table_id: '29005', results: [{ Nombre: 'Población', Data: [{ Anyo: 2026, T3_Periodo: 'A', Valor: 298535 }] }] },
            ],
          };
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;

    try {
      const logger = new ErrorLogger(() => undefined);
      const client = new IneMcpClient(
        {
          command: process.execPath,
          args: ['-e', mockScript],
          timeoutMs: 4000,
          adrhTimeoutMs: 150,
          adrhCooldownMs: 60_000,
          cacheTtlSeconds: 60,
        },
        logger,
      );
      const hospitalet = findTerritorioByCode('08101');
      const barcelona = findTerritorioByCode('08019');
      expect(hospitalet).toBeDefined();
      expect(barcelona).toBeDefined();
      if (!hospitalet || !barcelona) return;

      const start = Date.now();
      const first = await client.getDossier(hospitalet);
      const elapsed = Date.now() - start;

      expect(elapsed).toBeLessThan(1500);
      expect(first.status).toBe('ok');
      expect(first.indicadores.some((item) => item.valor === 298535)).toBe(true);
      expect(first.aviso).toContain('30824');

      const second = await client.getDossier(barcelona);
      expect(second.status).toBe('ok');
      expect(second.aviso).toContain('enfriamiento');
      expect((await client.healthCheck()).ok).toBe(true);

      const adrhCalls = readFileSync(adrhLog, 'utf8').trim().split('\n').filter(Boolean);
      expect(adrhCalls).toHaveLength(1);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('precalienta la sesión stdio con warmup() sin abrir un segundo proceso y no rompe si falla al arrancar', async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'pulso-warmup-'));
    const startsFile = path.join(tmpDir, 'starts.log');
    const mockScript = `
      const fs = require('node:fs');
      fs.appendFileSync(${JSON.stringify(startsFile)}, 'start\\n');
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        if (name === 'ine_select_multiple_values') {
          const payload = {
            results: [
              { table_id: '29005', group_id: '89616', values: [{ FK_Variable: 19, Id: 2665, Nombre: 'Barcelona' }] },
              { table_id: '29005', group_id: '89617', values: [{ FK_Variable: 18, Id: 451, Nombre: 'Total' }] },
            ],
          };
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          return;
        }
        if (name === 'ine_select_multiple_table_data') {
          const payload = {
            results: [
              { table_id: '29005', results: [{ Nombre: 'Población', Data: [{ Anyo: 2026, T3_Periodo: 'A', Valor: 1729553 }] }] },
            ],
          };
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;

    try {
      const logger = new ErrorLogger(() => undefined);
      const client = new IneMcpClient(
        {
          command: process.execPath,
          args: ['-e', mockScript],
          timeoutMs: 3000,
          adrhTimeoutMs: 150,
          cacheTtlSeconds: 60,
        },
        logger,
      );
      await client.warmup();
      const barcelona = findTerritorioByCode('08019');
      expect(barcelona).toBeDefined();
      if (!barcelona) return;

      const dossier = await client.getDossier(barcelona);
      expect(dossier.status).toBe('ok');
      expect(dossier.indicadores.some((item) => item.valor === 1729553)).toBe(true);
      const starts = readFileSync(startsFile, 'utf8').trim().split('\n').filter(Boolean);
      expect(starts).toHaveLength(1);

      const brokenClient = new IneMcpClient(
        { command: 'comando-inexistente-warmup-xyz', args: [], timeoutMs: 1000, cacheTtlSeconds: 60 },
        logger,
      );
      await expect(brokenClient.warmup()).resolves.toBeUndefined();
      expect((await brokenClient.healthCheck()).ok).toBe(true);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('descarga ADRH (30824) en segundo plano sin cachear la ficha incompleta y luego sirve la completa', async () => {
    const mockScript = `
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        if (name === 'ine_select_multiple_values') {
          const payload = {
            results: [
              { table_id: '29005', group_id: '89616', values: [{ FK_Variable: 19, Id: 1796, Nombre: "Hospitalet de Llobregat, L'" }] },
              { table_id: '29005', group_id: '89617', values: [{ FK_Variable: 18, Id: 451, Nombre: 'Total' }] },
            ],
          };
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          return;
        }
        if (name === 'ine_select_multiple_table_data') {
          const payload = {
            results: [
              { table_id: '29005', results: [{ Nombre: 'Población', Data: [{ Anyo: 2026, T3_Periodo: 'A', Valor: 298535 }] }] },
            ],
          };
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } }) + '\\n');
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;

    const logger = new ErrorLogger(() => undefined);
    let fetchCalls = 0;
    const adrhFetcher: AdrhFetcher = async (_territorio, dpopMunFilter) => {
      fetchCalls += 1;
      expect(dpopMunFilter).toBe('19:1796');
      await new Promise((resolve) => setTimeout(resolve, 220));
      return {
        table_id: '30824',
        applied_filters: [dpopMunFilter],
        applied_period: 'nult=2',
        results: [
          { Nombre: 'Renta neta media por persona', Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 13794 }] },
          { Nombre: 'Mediana de la renta por unidad de consumo', Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 18550 }] },
          { Nombre: 'Renta neta media por hogar', Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 38778 }] },
        ],
      };
    };

    const client = new IneMcpClient(
      {
        command: process.execPath,
        args: ['-e', mockScript],
        timeoutMs: 4000,
        adrhFetcher,
        adrhWaitMs: 40,
        adrhBackgroundTimeoutMs: 2000,
        adrhRetryCooldownMs: 60_000,
        cacheTtlSeconds: 300,
      },
      logger,
    );
    const hospitalet = findTerritorioByCode('08101');
    expect(hospitalet).toBeDefined();
    if (!hospitalet) return;

    const firstStart = Date.now();
    const first = await client.getDossier(hospitalet);
    const firstElapsed = Date.now() - firstStart;
    expect(firstElapsed).toBeLessThan(1500);
    expect(first.status).toBe('ok');
    expect(first.indicadores.some((i) => i.id === 'dpop-poblacion')).toBe(true);
    expect(first.indicadores.some((i) => i.id === 'adrh-renta-persona')).toBe(false);
    expect(first.aviso).toContain('no se guarda como definitiva');

    await new Promise((resolve) => setTimeout(resolve, 280));

    const second = await client.getDossier(hospitalet);
    expect(second.status).toBe('ok');
    expect(second.aviso).toBeUndefined();
    expect(second.indicadores.some((i) => i.id === 'adrh-renta-persona' && i.valor === 13794)).toBe(true);
    expect(second.indicadores.some((i) => i.id === 'adrh-mediana-uc' && i.valor === 18550)).toBe(true);
    expect(second.indicadores.some((i) => i.id === 'adrh-renta-hogar' && i.valor === 38778)).toBe(true);
    expect(fetchCalls).toBe(1);

    const third = await client.getDossier(hospitalet);
    expect(third.trazasMcp.every((t) => t.status === 'cached')).toBe(true);
    expect(third.indicadores.some((i) => i.id === 'adrh-renta-persona')).toBe(true);
  });

  it('sirve renta ADRH en la primera llamada si responde rápido dentro de adrhWaitMs', async () => {
    const mockScript = `
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        if (name === 'ine_select_multiple_values') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify({ results: [{ table_id: '29005', group_id: '89616', values: [{ FK_Variable: 19, Id: 1796, Nombre: "Hospitalet de Llobregat, L'" }] }, { table_id: '29005', group_id: '89617', values: [{ FK_Variable: 18, Id: 451, Nombre: 'Total' }] }] }) }] } }) + '\\n');
          return;
        }
        if (name === 'ine_select_multiple_table_data') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify({ results: [{ table_id: '29005', results: [{ Nombre: 'Población', Data: [{ Anyo: 2026, T3_Periodo: 'A', Valor: 298535 }] }] }] }) }] } }) + '\\n');
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;

    const logger = new ErrorLogger(() => undefined);
    const client = new IneMcpClient(
      {
        command: process.execPath,
        args: ['-e', mockScript],
        timeoutMs: 4000,
        adrhFetcher: async () => ({
          table_id: '30824',
          applied_filters: ['19:1796'],
          results: [
            { Nombre: 'Renta neta media por persona', Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 13794 }] },
          ],
        }),
        adrhWaitMs: 500,
        cacheTtlSeconds: 300,
      },
      logger,
    );
    const hospitalet = findTerritorioByCode('08101');
    expect(hospitalet).toBeDefined();
    if (!hospitalet) return;

    const first = await client.getDossier(hospitalet);
    expect(first.aviso).toBeUndefined();
    expect(first.indicadores.some((i) => i.id === 'adrh-renta-persona' && i.valor === 13794)).toBe(true);

    const second = await client.getDossier(hospitalet);
    expect(second.trazasMcp.every((t) => t.status === 'cached')).toBe(true);
  });

  it('no cachea ficha incompleta si adrhFetcher falla y rechaza filtros inválidos sin red', async () => {
    const mockScript = `
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        if (name === 'ine_select_multiple_values') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify({ results: [{ table_id: '29005', group_id: '89616', values: [{ FK_Variable: 19, Id: 1796, Nombre: "Hospitalet de Llobregat, L'" }] }, { table_id: '29005', group_id: '89617', values: [{ FK_Variable: 18, Id: 451, Nombre: 'Total' }] }] }) }] } }) + '\\n');
          return;
        }
        if (name === 'ine_select_multiple_table_data') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify({ results: [{ table_id: '29005', results: [{ Nombre: 'Población', Data: [{ Anyo: 2026, T3_Periodo: 'A', Valor: 298535 }] }] }] }) }] } }) + '\\n');
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;

    const logger = new ErrorLogger(() => undefined);
    const hospitalet = findTerritorioByCode('08101');
    expect(hospitalet).toBeDefined();
    if (!hospitalet) return;

    const fetcher = createIneBaseAdrhFetcher();
    expect(await fetcher(hospitalet, 'invalid-filter', new AbortController().signal)).toBeNull();

    const client = new IneMcpClient(
      {
        command: process.execPath,
        args: ['-e', mockScript],
        timeoutMs: 4000,
        adrhFetcher: async () => {
          throw new Error('simulated INE failure');
        },
        adrhWaitMs: 200,
        adrhRetryCooldownMs: 60_000,
        cacheTtlSeconds: 300,
      },
      logger,
    );

    const first = await client.getDossier(hospitalet);
    expect(first.status).toBe('ok');
    expect(first.aviso).toContain('no se guarda como definitiva');
    expect((await client.healthCheck()).ok).toBe(true);

    const second = await client.getDossier(hospitalet);
    expect(second.trazasMcp.every((t) => t.status === 'cached')).toBe(false);
    expect(second.indicadores.some((i) => i.id === 'dpop-poblacion')).toBe(true);
  });

  it('impide fallback a otro municipio en selectBestValue y desambigua homónimos por código INE', () => {
    const wrongCandidate = selectBestValue(
      [
        { FK_Variable: 19, Id: 959, Codigo: '44005', Nombre: 'Aguilar del Alfambra' },
        { FK_Variable: 19, Id: 962, Codigo: '44016', Nombre: 'Alfambra' },
      ],
      "Alfàs del Pi, l'",
      19,
      '03011',
    );
    expect(wrongCandidate).toBeUndefined();

    const noVar19 = selectBestValue(
      [{ FK_Variable: 846, Id: 330734, Nombre: "Alfàs del Pi, l'" }],
      "Alfàs del Pi, l'",
      19,
      '03011',
    );
    expect(noVar19).toBeUndefined();

    const homonym = selectBestValue(
      [
        { FK_Variable: 19, Id: 1001, Codigo: '16135', Nombre: 'Moya' },
        { FK_Variable: 19, Id: 2002, Codigo: '35013', Nombre: 'Moya' },
      ],
      'Moya',
      19,
      '35013',
    );
    expect(toTvFilter(homonym)).toBe('19:2002');

    const bilingual = selectBestValue(
      [{ FK_Variable: 19, Id: 6000, Codigo: '46250', Nombre: 'Valencia/València' }],
      'València',
      19,
    );
    expect(toTvFilter(bilingual)).toBe('19:6000');
  });

  it('resuelve código INE con IneMunicipalityIndex (caché, dedup y enfriamiento ante fallo)', async () => {
    const logger = new ErrorLogger(() => undefined);
    let calls = 0;
    const index = new IneMunicipalityIndex(
      async () => {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 25));
        return [
          { FK_Variable: 19, Id: 1641, Codigo: '03011', Nombre: "Alfàs del Pi, l'" },
          { FK_Variable: 19, Id: 959, Codigo: '44005', Nombre: 'Aguilar del Alfambra' },
          { FK_Variable: 19, Id: 'bad', Codigo: '03011', Nombre: 'Invalid' },
          { FK_Variable: 846, Id: 9999, Codigo: '03011', Nombre: 'District' },
        ];
      },
      { cacheTtlSeconds: 60, timeoutMs: 2_000, retryCooldownMs: 60_000 },
      logger,
    );

    const [r1, r2] = await Promise.all([
      index.resolveFilter('03011'),
      index.resolveFilter('44005'),
    ]);
    expect(r1).toBe('19:1641');
    expect(r2).toBe('19:959');
    expect(await index.resolveFilter('03011')).toBe('19:1641');
    expect(await index.resolveFilter('bad')).toBeUndefined();
    expect(calls).toBe(1);

    let failCalls = 0;
    const failing = new IneMunicipalityIndex(
      async () => {
        failCalls += 1;
        throw new Error('upstream down');
      },
      { retryCooldownMs: 60_000 },
      logger,
    );
    expect(await failing.resolveFilter('03011')).toBeUndefined();
    expect(await failing.resolveFilter('03011')).toBeUndefined();
    expect(failCalls).toBe(1);
  });

  it('usa 19:1641 del índice municipal tanto en DPOP (29005) como en ADRH (30824) aunque Step 4 devuelva Aguilar del Alfambra', async () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'pulso-mun-idx-'));
    const tvLog = path.join(tmpDir, 'tv.json');
    const mockScript = `
      const fs = require('node:fs');
      const rl = require('node:readline').createInterface({ input: process.stdin });
      rl.on('line', (line) => {
        if (!line.trim()) return;
        const req = JSON.parse(line);
        if (typeof req.id !== 'number') return;
        if (req.method === 'initialize') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { protocolVersion: '2024-11-05' } }) + '\\n');
          return;
        }
        const name = req.params && req.params.name;
        if (name === 'ine_select_multiple_values') {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify({ results: [{ table_id: '29005', group_id: '89616', values: [{ FK_Variable: 19, Id: 959, Codigo: '44005', Nombre: 'Aguilar del Alfambra' }] }, { table_id: '29005', group_id: '89617', values: [{ FK_Variable: 18, Id: 451, Nombre: 'Total' }] }] }) }] } }) + '\\n');
          return;
        }
        if (name === 'ine_select_multiple_table_data') {
          fs.writeFileSync(${JSON.stringify(tvLog)}, JSON.stringify(req.params.arguments.params.requests));
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: JSON.stringify({ results: [{ table_id: '29005', applied_filters: ['19:1641', '18:451'], results: [{ Nombre: "Alfàs del Pi, l'. Total. Total habitantes. Personas.", Data: [{ Anyo: 2026, T3_Periodo: 'A', Valor: 21540 }] }] }] }) }] } }) + '\\n');
          return;
        }
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { content: [{ type: 'text', text: '{}' }] } }) + '\\n');
      });
    `;

    try {
      const seenAdrhFilters: string[] = [];
      const logger = new ErrorLogger(() => undefined);
      const client = new IneMcpClient(
        {
          command: process.execPath,
          args: ['-e', mockScript],
          timeoutMs: 4000,
          municipalityIndexFetcher: async () => [
            { FK_Variable: 19, Id: 959, Codigo: '44005', Nombre: 'Aguilar del Alfambra' },
            { FK_Variable: 19, Id: 1641, Codigo: '03011', Nombre: "Alfàs del Pi, l'" },
          ],
          adrhFetcher: async (_territorio, dpopMunFilter) => {
            seenAdrhFilters.push(dpopMunFilter);
            return {
              table_id: '30824',
              applied_filters: [dpopMunFilter],
              results: [
                { Nombre: 'Renta neta media por persona', Data: [{ Anyo: 2024, T3_Periodo: 'A', Valor: 13135 }] },
              ],
            };
          },
          adrhWaitMs: 500,
          cacheTtlSeconds: 300,
        },
        logger,
      );

      const alfas = findTerritorioByCode('03011');
      expect(alfas).toBeDefined();
      if (!alfas) return;

      const dossier = await client.getDossier(alfas);
      const sentRequests = JSON.parse(readFileSync(tvLog, 'utf8')) as Array<{ table_id: string; tv: string[] }>;
      expect(sentRequests.find((r) => r.table_id === '29005')?.tv).toEqual(['19:1641', '18:451']);
      expect(seenAdrhFilters).toEqual(['19:1641']);
      expect(dossier.indicadores.find((i) => i.id === 'dpop-poblacion')?.valor).toBe(21540);
      expect(dossier.indicadores.find((i) => i.id === 'adrh-renta-persona')?.valor).toBe(13135);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
