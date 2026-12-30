import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import type { IneDataClient } from '../../domain/types.js';
import { ErrorLogger } from '../../infrastructure/ErrorLogger.js';
import { StubIneDataClient } from '../../infrastructure/StubIneDataClient.js';
import { createAppServer } from './app.js';

const logger = new ErrorLogger();
logger.installProcessHandlers();

const port = Number(process.env.PORT ?? 4180);
const host = process.env.HOST ?? '127.0.0.1';
const mode = (process.env.INE_DATA_MODE ?? 'stub').trim().toLowerCase();

async function createDataClient(): Promise<IneDataClient> {
  if (mode === 'mcp') {
    const { createIneBaseAdrhFetcher } = await import('../../infrastructure/AdrhLoader.js');
    const { createIneBaseMunicipalityIndexFetcher } = await import(
      '../../infrastructure/IneMunicipalityIndex.js'
    );
    const { IneMcpClient } = await import('../../infrastructure/IneMcpClient.js');
    const httpUrl = process.env.INE_MCP_URL?.trim();
    const argsRaw = process.env.INE_MCP_ARGS?.trim() ?? '';
    return new IneMcpClient(
      {
        command: process.env.INE_MCP_COMMAND?.trim() || 'uvx',
        args: argsRaw ? argsRaw.split(',').map((item) => item.trim()).filter(Boolean) : [],
        ...(httpUrl ? { httpUrl } : {}),
        timeoutMs: Number(process.env.INE_MCP_TIMEOUT_MS ?? 45_000),
        adrhFetcher: createIneBaseAdrhFetcher(),
        municipalityIndexFetcher: createIneBaseMunicipalityIndexFetcher(),
        adrhWaitMs: Number(process.env.INE_ADRH_WAIT_MS ?? 2_500),
        adrhBackgroundTimeoutMs: Number(process.env.INE_ADRH_BG_TIMEOUT_MS ?? 30_000),
        cacheTtlSeconds: Number(process.env.INE_CACHE_TTL_SECONDS ?? 900),
      },
      logger,
    );
  }
  return new StubIneDataClient();
}

const currentDir = dirname(fileURLToPath(import.meta.url));
const publicDir = resolve(currentDir, '../../../public');

const dataClient = await createDataClient();
const server = createAppServer({
  dataClient,
  logger,
  publicDir,
});

server.listen(port, host, () => {
  logger.info('Servidor Pulso Inmobiliario INE iniciado', {
    url: `http://${host}:${port}`,
    dataMode: mode,
    sentryConfigured: logger.isSentryConfigured(),
  });
  if (mode === 'mcp') {
    void dataClient.warmup?.();
  }
});
