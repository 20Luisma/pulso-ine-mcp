import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, normalize, resolve, sep } from 'node:path';
import {
  DomainValidationError,
  GetMunicipioDossier,
  TerritorioNotFoundError,
} from '../../application/GetMunicipioDossier.js';
import { ListTerritorios } from '../../application/ListTerritorios.js';
import type { IneDataClient } from '../../domain/types.js';
import type { ErrorLogger } from '../../infrastructure/ErrorLogger.js';
import { applySecurityHeaders, sendJson } from './httpHeaders.js';
import { InMemoryRateLimiter, resolveClientIp } from './rateLimiter.js';

export interface AppServerOptions {
  readonly dataClient: IneDataClient;
  readonly logger: ErrorLogger;
  readonly publicDir: string;
  readonly rateLimitMax?: number;
  readonly rateLimitWindowMs?: number;
  readonly trustProxy?: boolean;
}

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const LONG_CACHE_EXTENSIONS = new Set<string>(['.png', '.svg', '.css', '.js', '.ico']);

function staticCacheControl(ext: string): string {
  return LONG_CACHE_EXTENSIONS.has(ext) ? 'public, max-age=3600' : 'public, max-age=300';
}

export function createAppServer(options: AppServerOptions): Server {
  const { dataClient, logger, publicDir } = options;
  const resolvedPublicDir = resolve(publicDir);
  const listTerritorios = new ListTerritorios();
  const getDossier = new GetMunicipioDossier(dataClient);
  const rateLimiter = new InMemoryRateLimiter(
    options.rateLimitMax ?? 60,
    options.rateLimitWindowMs ?? 60_000,
  );
  const trustProxy = options.trustProxy ?? process.env.TRUST_PROXY !== 'false';

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? 'GET';
    if (method !== 'GET' && method !== 'HEAD') {
      sendJson(res, 405, { error: 'Método HTTP no permitido. Solo se admiten consultas GET.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    } catch {
      sendJson(res, 400, { error: 'invalid_url', message: 'URL de solicitud no válida.' });
      return;
    }
    const pathname = parsedUrl.pathname;

    if (pathname === '/api/health') {
      const health = await dataClient.healthCheck();
      sendJson(res, health.ok ? 200 : 503, {
        status: health.ok ? 'ok' : 'degraded',
        mode: health.mode,
        detail: health.detail,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    if (pathname === '/api/territorios' || pathname === '/api/dossier') {
      const decision = rateLimiter.check(resolveClientIp(req, trustProxy));
      if (!decision.allowed) {
        res.setHeader('Retry-After', String(decision.retryAfterSeconds));
        sendJson(res, 429, { error: 'Demasiadas solicitudes. Intente nuevamente en unos segundos.' });
        return;
      }
    }

    if (pathname === '/api/territorios') {
      const provincia = parsedUrl.searchParams.get('provincia')?.trim();
      const q = parsedUrl.searchParams.get('q')?.trim();
      sendJson(
        res,
        200,
        listTerritorios.execute({
          ...(provincia ? { provincia } : {}),
          ...(q ? { q } : {}),
        }),
      );
      return;
    }

    if (pathname === '/api/dossier') {
      const municipio = parsedUrl.searchParams.get('municipio') ?? '';
      try {
        const dossier = await getDossier.execute(municipio);
        sendJson(res, 200, dossier);
      } catch (err) {
        if (err instanceof DomainValidationError || err instanceof TerritorioNotFoundError) {
          sendJson(res, err.statusCode, { error: err.message });
          return;
        }
        logger.error('Error inesperado generando ficha territorial', err, { municipio });
        sendJson(res, 500, { error: 'Error interno al consultar los indicadores oficiales.' });
      }
      return;
    }

    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: `Ruta API no encontrada: ${pathname}` });
      return;
    }

    await serveStaticFile(pathname, resolvedPublicDir, res, method === 'HEAD');
  };

  return createServer((req, res) => {
    void handleRequest(req, res).catch((err) => {
      logger.error('Error crítico en manejador HTTP', err);
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Error interno del servidor.' });
      }
    });
  });
}

async function serveStaticFile(
  pathname: string,
  resolvedPublicDir: string,
  res: ServerResponse,
  headOnly = false,
): Promise<void> {
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendJson(res, 400, { error: 'invalid_path' });
    return;
  }
  if (decodedPath.includes('\0')) {
    sendJson(res, 400, { error: 'invalid_path' });
    return;
  }
  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  const normalized = normalize(relativePath);
  const fullPath = resolve(resolvedPublicDir, normalized);

  if (fullPath !== resolvedPublicDir && !fullPath.startsWith(`${resolvedPublicDir}${sep}`)) {
    sendJson(res, 403, { error: 'Acceso denegado.' });
    return;
  }

  try {
    const content = await readFile(fullPath);
    const ext = extname(fullPath).toLowerCase();
    const mimeType = MIME_TYPES[ext] ?? 'application/octet-stream';
    applySecurityHeaders(res);
    res.writeHead(200, {
      'Content-Type': mimeType,
      'Cache-Control': staticCacheControl(ext),
    });
    res.end(headOnly ? undefined : content);
  } catch {
    applySecurityHeaders(res);
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(headOnly ? undefined : 'Recurso no encontrado (404).');
  }
}
