import { describe, expect, it } from 'vitest';
import { findTerritorioByCode } from '../../src/domain/territorios.js';
import { ErrorLogger } from '../../src/infrastructure/ErrorLogger.js';
import { extractJsonFromToolResult, IneMcpClient } from '../../src/infrastructure/IneMcpClient.js';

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
});
