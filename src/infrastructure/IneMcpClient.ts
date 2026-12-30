import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { buildExecutiveSummary } from '../domain/metrics.js';
import type {
  FichaZonaInmobiliaria,
  HealthStatus,
  IneDataClient,
  McpTraceEvent,
  Territorio,
} from '../domain/types.js';
import { AdrhLoader, type AdrhFetcher } from './AdrhLoader.js';
import type { ErrorLogger } from './ErrorLogger.js';
import { IneMunicipalityIndex, type MunicipalityIndexFetcher } from './IneMunicipalityIndex.js';
import { buildLiveIndicators, type IneStep5TableResult } from './ineMcpParser.js';
import {
  buildAdrhStep4Requests,
  buildDegradedDossier,
  buildFastStep4Requests,
  buildStep5Requests,
  extractJsonFromToolResult,
  runSessionInitSteps,
  type Step4ResultItem,
} from './ineMcpRequests.js';
import { StdioMcpSession, type McpSessionLike } from './StdioMcpSession.js';

export { extractJsonFromToolResult };

export interface IneMcpClientConfig {
  readonly command: string;
  readonly args: readonly string[];
  readonly httpUrl?: string;
  readonly timeoutMs: number;
  readonly adrhTimeoutMs?: number;
  readonly adrhCooldownMs?: number;
  readonly adrhFetcher?: AdrhFetcher;
  readonly adrhWaitMs?: number;
  readonly adrhBackgroundTimeoutMs?: number;
  readonly adrhRetryCooldownMs?: number;
  readonly municipalityIndexFetcher?: MunicipalityIndexFetcher;
  readonly cacheTtlSeconds: number;
}

interface CacheEntry {
  readonly expiresAt: number;
  readonly value: FichaZonaInmobiliaria;
}

export class IneMcpClient implements IneDataClient {
  public readonly mode = 'mcp' as const;
  private readonly cache = new Map<string, CacheEntry>();
  private client: McpSessionLike | null = null;
  private sessionInitialized = false;
  private initTraces: McpTraceEvent[] = [];
  private initPromise: Promise<McpSessionLike> | null = null;
  private opChain: Promise<void> = Promise.resolve();
  private lastFailure: { readonly detail: string; readonly at: number } | null = null;
  private adrhCooldownUntil = 0;
  private readonly adrhLoader: AdrhLoader | null;
  private readonly munIndex: IneMunicipalityIndex | null;

  constructor(
    private readonly config: IneMcpClientConfig,
    private readonly logger: ErrorLogger,
  ) {
    this.munIndex = config.municipalityIndexFetcher
      ? new IneMunicipalityIndex(config.municipalityIndexFetcher, {}, logger)
      : null;
    this.adrhLoader = config.adrhFetcher
      ? new AdrhLoader(
          config.adrhFetcher,
          {
            cacheTtlSeconds: config.cacheTtlSeconds,
            backgroundTimeoutMs: config.adrhBackgroundTimeoutMs ?? 30_000,
            retryCooldownMs: config.adrhRetryCooldownMs ?? 60_000,
          },
          logger,
        )
      : null;
  }

  private getAdrhTimeoutMs(): number {
    return this.config.adrhTimeoutMs ?? Math.min(this.config.timeoutMs, 5_000);
  }

  private getAdrhCooldownMs(): number {
    return this.config.adrhCooldownMs ?? 10 * 60_000;
  }

  public async warmup(): Promise<void> {
    void this.munIndex?.warmup();
    try {
      await this.runSerialized(async () => {
        await this.ensureInitializedSession();
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn('Precalentamiento inicial de sesión es-ine/mcp fallido; se reintentará bajo demanda.', {
        detail,
      });
    }
  }

  public async healthCheck(): Promise<HealthStatus> {
    if (this.client && this.client.isAlive && !this.client.isAlive()) {
      const detail = 'La sesión MCP stdio finalizó inesperadamente.';
      this.lastFailure = { detail, at: Date.now() };
      await this.resetSession();
      return { ok: false, mode: this.mode, detail };
    }

    if (this.lastFailure !== null) {
      return {
        ok: false,
        mode: this.mode,
        detail: `Último fallo del cliente es-ine/mcp: ${this.lastFailure.detail}`,
      };
    }

    if (!this.config.httpUrl && /[\\/]/.test(this.config.command)) {
      try {
        await access(this.config.command, constants.X_OK);
      } catch {
        return {
          ok: false,
          mode: this.mode,
          detail: `El ejecutable es-ine/mcp no existe o no es ejecutable: ${this.config.command}.`,
        };
      }
    }

    const target = this.config.httpUrl
      ? `Streamable HTTP (${this.config.httpUrl})`
      : `stdio (${this.config.command} ${this.config.args.join(' ')})`;
    return {
      ok: true,
      mode: this.mode,
      detail: `Cliente MCP oficial conectado a es-ine/mcp vía ${target}.`,
    };
  }

  public async getDossier(territorio: Territorio): Promise<FichaZonaInmobiliaria> {
    const immediate = this.readCache(territorio.codigoIne);
    if (immediate) return immediate;

    return this.runSerialized(async () => {
      const cached = this.readCache(territorio.codigoIne);
      if (cached) return cached;
      return this.fetchDossierInternal(territorio);
    });
  }

  private readCache(codigoIne: string): FichaZonaInmobiliaria | null {
    const cached = this.cache.get(codigoIne);
    if (!cached || cached.expiresAt <= Date.now()) return null;
    return {
      ...cached.value,
      generatedAt: new Date().toISOString(),
      trazasMcp: cached.value.trazasMcp.map((trace) => ({ ...trace, status: 'cached' as const })),
    };
  }

  private runSerialized<T>(task: () => Promise<T>): Promise<T> {
    const next = this.opChain.then(task, task);
    this.opChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async runTablePhase(
    client: McpSessionLike,
    territorio: Territorio,
    step4Requests: ReturnType<typeof buildFastStep4Requests>,
    label: string,
    timeoutMs: number = this.config.timeoutMs,
    resolvedMunFilter?: string,
  ): Promise<{
    step5Requests: Array<{ table_id: string; tv: string[]; nult: number }>;
    step5Results: readonly IneStep5TableResult[];
    step4DurationMs: number;
    step5DurationMs: number;
  }> {
    const step4Start = Date.now();
    const step4Raw = await this.withTimeout(
      client.callTool({
        name: 'ine_select_multiple_values',
        arguments: { params: { requests: step4Requests } },
      }),
      `ine_select_multiple_values (${label})`,
      timeoutMs,
    );
    const step4DurationMs = Date.now() - step4Start;
    const step4Json = extractJsonFromToolResult(step4Raw);
    const step4Results = (step4Json?.results as readonly Step4ResultItem[] | undefined) ?? [];
    const step5Requests = buildStep5Requests(territorio, step4Results, resolvedMunFilter);

    const step5Start = Date.now();
    const step5Raw =
      step5Requests.length > 0
        ? await this.withTimeout(
            client.callTool({
              name: 'ine_select_multiple_table_data',
              arguments: { params: { requests: step5Requests, det: 0, tip: 'A' } },
            }),
            `ine_select_multiple_table_data (${label})`,
            timeoutMs,
          )
        : null;
    const step5DurationMs = Date.now() - step5Start;
    const step5Json = extractJsonFromToolResult(step5Raw);
    const step5Results = (step5Json?.results as readonly IneStep5TableResult[] | undefined) ?? [];
    return { step5Requests, step5Results, step4DurationMs, step5DurationMs };
  }

  private async fetchDossierInternal(territorio: Territorio): Promise<FichaZonaInmobiliaria> {
    const trazas: McpTraceEvent[] = [];
    try {
      const client = await this.ensureInitializedSession();
      trazas.push(...this.initTraces.map((t) => ({ ...t, status: 'cached' as const })));

      const resolvedMun = await this.munIndex?.resolveFilter(territorio.codigoIne);
      const fast = await this.runTablePhase(client, territorio, buildFastStep4Requests(territorio), 'fast', this.config.timeoutMs, resolvedMun);
      let adrhResults: readonly IneStep5TableResult[] = [];
      let adrhRequests: Array<{ table_id: string; tv: string[]; nult: number }> = [];
      let partialNotice: string | undefined;
      let step4Ms = fast.step4DurationMs;
      let step5Ms = fast.step5DurationMs;

      const dpopMun = fast.step5Requests
        .find((r) => r.table_id === '29005')
        ?.tv.find((v) => v.startsWith('19:'));

      if (this.adrhLoader && dpopMun) {
        const bg = await this.adrhLoader.resolveWithinWait(
          territorio,
          dpopMun,
          this.config.adrhWaitMs ?? 2_500,
        );
        adrhResults = bg.results;
        trazas.push(bg.trace);
        partialNotice = bg.partialNotice;
      } else if (Date.now() < this.adrhCooldownUntil) {
        trazas.push({
          step: 4,
          tool: 'ine_select_multiple_values (30824)',
          argsSummary: `municipio=${territorio.municipio} (${territorio.codigoIne})`,
          durationMs: 0,
          status: 'error',
          detail: 'ADRH (30824) en enfriamiento temporal tras timeout previo.',
        });
        partialNotice =
          'La tabla ADRH (30824) está temporalmente en enfriamiento tras un timeout en INEbase; se muestran los restantes indicadores oficiales disponibles.';
      } else {
        try {
          const adrh = await this.runTablePhase(
            client,
            territorio,
            buildAdrhStep4Requests(territorio),
            '30824',
            this.getAdrhTimeoutMs(),
            resolvedMun,
          );
          adrhResults = adrh.step5Results;
          adrhRequests = adrh.step5Requests;
          step4Ms += adrh.step4DurationMs;
          step5Ms += adrh.step5DurationMs;
        } catch (adrhErr) {
          this.adrhCooldownUntil = Date.now() + this.getAdrhCooldownMs();
          const detail = adrhErr instanceof Error ? adrhErr.message : String(adrhErr);
          this.logger.warn('Tabla ADRH (30824) omitida por fallo/timeout; se mantienen tablas rápidas.', {
            codigoIne: territorio.codigoIne,
            detail,
          });
          await this.resetSession();
          setImmediate(() => {
            void this.warmup();
          });
          trazas.push({
            step: 4,
            tool: 'ine_select_multiple_values (30824)',
            argsSummary: `municipio=${territorio.municipio} (${territorio.codigoIne})`,
            durationMs: 0,
            status: 'error',
            detail,
          });
          partialNotice =
            'La tabla ADRH (30824) agotó el tiempo de espera en INEbase; se muestran los restantes indicadores oficiales disponibles.';
        }
      }

      const allRequests = [...adrhRequests, ...fast.step5Requests];
      trazas.push({
        step: 4,
        tool: 'ine_select_multiple_values',
        argsSummary: `municipio=${territorio.municipio} (${territorio.codigoIne}), prov=${territorio.provincia}, ccaa=${territorio.comunidadAutonoma}`,
        durationMs: step4Ms,
        status: allRequests.length > 0 ? 'ok' : 'error',
        detail: `${allRequests.length} tablas con filtros tv (FK_Variable:Id) resueltos en sesión MCP.`,
      });

      const indicadores = buildLiveIndicators(territorio, [...fast.step5Results, ...adrhResults]);
      trazas.push({
        step: 5,
        tool: 'ine_select_multiple_table_data',
        argsSummary: `tables=[${allRequests.map((r) => r.table_id).join(', ')}], nult=2`,
        durationMs: step5Ms,
        status: indicadores.length > 0 ? 'ok' : 'error',
        detail: `${indicadores.length} indicadores oficiales extraídos en vivo de INEbase.`,
      });

      const dossier: FichaZonaInmobiliaria = {
        territorio,
        generatedAt: new Date().toISOString(),
        dataMode: this.mode,
        status: indicadores.length > 0 ? 'ok' : 'degraded',
        resumenEjecutivo: buildExecutiveSummary(territorio, indicadores),
        indicadores,
        trazasMcp: trazas,
        ...(partialNotice && indicadores.length > 0 ? { aviso: partialNotice } : {}),
      };

      if (indicadores.length > 0) {
        this.lastFailure = null;
        if (!partialNotice) {
          this.cache.set(territorio.codigoIne, {
            expiresAt: Date.now() + this.config.cacheTtlSeconds * 1000,
            value: dossier,
          });
        }
      } else {
        this.lastFailure = {
          detail: partialNotice ?? `Sin indicadores devueltos para ${territorio.codigoIne}.`,
          at: Date.now(),
        };
      }
      return dossier;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.lastFailure = { detail, at: Date.now() };
      await this.resetSession();
      this.logger.error('Fallo al consultar el servidor MCP oficial del INE', error, {
        codigoIne: territorio.codigoIne,
      });
      trazas.push({
        step: trazas.length + 1,
        tool: 'mcp_connection',
        argsSummary: this.config.httpUrl ?? `${this.config.command} ${this.config.args.join(' ')}`,
        durationMs: 0,
        status: 'error',
        detail,
      });

      return buildDegradedDossier(territorio, this.mode, trazas);
    }
  }

  private async ensureInitializedSession(): Promise<McpSessionLike> {
    if (this.client && this.sessionInitialized && (this.client.isAlive?.() ?? true)) {
      return this.client;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    const promise = this.initializeSession();
    this.initPromise = promise;
    try {
      return await promise;
    } finally {
      this.initPromise = null;
    }
  }

  private async initializeSession(): Promise<McpSessionLike> {
    const client = await this.openSession();
    const traces = await runSessionInitSteps(client, (promise, label) =>
      this.withTimeout(promise, label),
    );
    this.client = client;
    this.initTraces = traces;
    this.sessionInitialized = true;
    return client;
  }

  private async resetSession(): Promise<void> {
    this.sessionInitialized = false;
    this.initTraces = [];
    const current = this.client;
    this.client = null;
    if (current) {
      await current.close().catch(() => undefined);
    }
  }

  private async openSession(): Promise<McpSessionLike> {
    if (this.config.httpUrl) {
      const { Client: McpClient } = await import('@modelcontextprotocol/sdk/client/index.js');
      const { StreamableHTTPClientTransport } = await import(
        '@modelcontextprotocol/sdk/client/streamableHttp.js'
      );
      const client = new McpClient({ name: 'pulso-ine-mcp', version: '0.1.0' }, { capabilities: {} });
      const transport = new StreamableHTTPClientTransport(new URL(this.config.httpUrl));
      await this.withTimeout(client.connect(transport), 'connect');
      return client;
    }
    const stdio = new StdioMcpSession(this.config.command, this.config.args, (reason) => {
      if (this.client === stdio) {
        this.sessionInitialized = false;
        this.lastFailure = { detail: reason, at: Date.now() };
      }
    });
    await this.withTimeout(stdio.connect(), 'connect');
    return stdio;
  }

  private async withTimeout<T>(
    promise: Promise<T>,
    label: string,
    timeoutMs: number = this.config.timeoutMs,
  ): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Timeout (${timeoutMs} ms) en operación MCP '${label}'.`));
      }, timeoutMs);
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    }
  }
}
