import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorLogger } from '../../src/infrastructure/ErrorLogger.js';
import { StubIneDataClient } from '../../src/infrastructure/StubIneDataClient.js';
import { createAppServer } from '../../src/interfaces/web/app.js';

describe('Web Interface: servidor HTTP y seguridad', () => {
  const logger = new ErrorLogger(() => undefined);
  const server = createAppServer({
    dataClient: new StubIneDataClient(),
    logger,
    publicDir: resolve(process.cwd(), 'public'),
  });

  let baseUrl = '';

  beforeAll(async () => {
    await new Promise<void>((resolveListen) => {
      server.listen(0, '127.0.0.1', () => {
        const address = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolveListen();
      });
    });
  });

  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolveClose) => {
      server.close(() => resolveClose());
    });
  });

  it('sirve /api/health con cabeceras de endurecimiento HTTP', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'self'");

    const body = (await res.json()) as { status: string; mode: string };
    expect(body.status).toBe('ok');
    expect(body.mode).toBe('stub');
  });

  it('devuelve catálogo territorial y ficha oficial válida', async () => {
    const terrRes = await fetch(`${baseUrl}/api/territorios`);
    expect(terrRes.status).toBe(200);
    const terrData = (await terrRes.json()) as { total: number };
    expect(terrData.total).toBeGreaterThan(0);

    const dossierRes = await fetch(`${baseUrl}/api/dossier?municipio=28079`);
    expect(dossierRes.status).toBe(200);
    const dossier = (await dossierRes.json()) as { territorio: { municipio: string } };
    expect(dossier.territorio.municipio).toBe('Madrid');
  });

  it('responde 400, 404 y 405 en caminos negativos y sirve index.html', async () => {
    const badReq = await fetch(`${baseUrl}/api/dossier?municipio=INVALID`);
    expect(badReq.status).toBe(400);

    const notFoundMun = await fetch(`${baseUrl}/api/dossier?municipio=99999`);
    expect(notFoundMun.status).toBe(404);

    const notFoundApi = await fetch(`${baseUrl}/api/no-existe`);
    expect(notFoundApi.status).toBe(404);

    const notFoundStatic = await fetch(`${baseUrl}/archivo-inexistente.html`);
    expect(notFoundStatic.status).toBe(404);

    const badMethod = await fetch(`${baseUrl}/api/health`, { method: 'POST' });
    expect(badMethod.status).toBe(405);

    const homeRes = await fetch(`${baseUrl}/`);
    expect(homeRes.status).toBe(200);
    const html = await homeRes.text();
    expect(html).toContain('<html lang="es">');
    expect(html).toContain('Pulso Inmobiliario INE');

    const cssRes = await fetch(`${baseUrl}/css/tokens.css`);
    expect(cssRes.status).toBe(200);
    expect(cssRes.headers.get('content-type')).toContain('text/css');

    const jsRes = await fetch(`${baseUrl}/js/app.js`);
    expect(jsRes.status).toBe(200);
    expect(jsRes.headers.get('content-type')).toContain('text/javascript');
  });

  it('devuelve 503 cuando healthCheck falla y 500 ante error inesperado del cliente', async () => {
    const failingServer = createAppServer({
      dataClient: {
        mode: 'stub',
        async healthCheck() {
          return { ok: false, mode: 'stub', detail: 'Servicio degradado' };
        },
        async getDossier() {
          throw new Error('fallo simulado');
        },
      },
      logger,
      publicDir: resolve(process.cwd(), 'public'),
    });

    await new Promise<void>((resolveListen) => failingServer.listen(0, '127.0.0.1', resolveListen));
    const addr = failingServer.address() as AddressInfo;
    const failUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const h = await fetch(`${failUrl}/api/health`);
      expect(h.status).toBe(503);
      const d = await fetch(`${failUrl}/api/dossier?municipio=28079`);
      expect(d.status).toBe(500);
    } finally {
      failingServer.closeAllConnections();
      await new Promise<void>((resolveClose) => failingServer.close(() => resolveClose()));
    }
  });

  it('aplica rate limit (429 + Retry-After) y evita spoofing del primer hop de X-Forwarded-For', async () => {
    const limitedServer = createAppServer({
      dataClient: new StubIneDataClient(),
      logger,
      publicDir: resolve(process.cwd(), 'public'),
      rateLimitMax: 2,
      rateLimitWindowMs: 60_000,
      trustProxy: true,
    });

    await new Promise<void>((resolveListen) => limitedServer.listen(0, '127.0.0.1', resolveListen));
    const addr = limitedServer.address() as AddressInfo;
    const limitedUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const r1 = await fetch(`${limitedUrl}/api/territorios`, {
        headers: { 'X-Forwarded-For': '192.0.2.1, 198.51.100.5' },
      });
      const r2 = await fetch(`${limitedUrl}/api/territorios`, {
        headers: { 'X-Forwarded-For': '192.0.2.2, 198.51.100.5' },
      });
      const r3 = await fetch(`${limitedUrl}/api/territorios`, {
        headers: { 'X-Forwarded-For': '192.0.2.3, 198.51.100.5' },
      });
      const realIpAllowed = await fetch(`${limitedUrl}/api/territorios`, {
        headers: {
          'X-Real-IP': '203.0.113.20',
          'X-Forwarded-For': '192.0.2.4, 198.51.100.5',
        },
      });
      const healthStillOk = await fetch(`${limitedUrl}/api/health`, {
        headers: { 'X-Forwarded-For': '192.0.2.5, 198.51.100.5' },
      });

      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r3.status).toBe(429);
      expect(Number(r3.headers.get('retry-after'))).toBeGreaterThanOrEqual(1);
      expect(realIpAllowed.status).toBe(200);
      expect(healthStillOk.status).toBe(200);
    } finally {
      limitedServer.closeAllConnections();
      await new Promise<void>((resolveClose) => limitedServer.close(() => resolveClose()));
    }
  });

  it('devuelve 400 (no 500) ante URLs malformadas como //[' , async () => {
    const port = Number(new URL(baseUrl).port);
    const status = await new Promise<number>((resolveStatus, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'GET', path: '//[' }, (res) => {
        res.resume();
        res.on('end', () => resolveStatus(res.statusCode ?? 0));
      });
      req.on('error', reject);
      req.end();
    });
    expect(status).toBe(400);

    const badEncode = await fetch(`${baseUrl}/%E0%A4%A`);
    expect(badEncode.status).toBe(400);
  });
});
