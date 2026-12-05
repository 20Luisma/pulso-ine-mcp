import { describe, expect, it } from 'vitest';
import { findTerritorioByCode } from '../../src/domain/territorios.js';
import { ErrorLogger } from '../../src/infrastructure/ErrorLogger.js';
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

    expect(indicadores.length).toBe(6);
    expect(indicadores[0]?.valor).toBe(26306);
    expect(indicadores[2]?.valor).toBe(98727);
    expect(indicadores[3]?.variacionAnualPct).toBe(8.4);
  });
});
