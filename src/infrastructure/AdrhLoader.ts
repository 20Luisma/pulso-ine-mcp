import type { McpTraceEvent, Territorio } from '../domain/types.js';
import type { ErrorLogger } from './ErrorLogger.js';
import type { IneRawSeries, IneStep5TableResult } from './ineMcpParser.js';

export type AdrhFetcher = (
  territorio: Territorio,
  dpopMunFilter: string,
  signal: AbortSignal,
) => Promise<IneStep5TableResult | null>;

export interface AdrhLoaderOptions {
  readonly cacheTtlSeconds: number;
  readonly backgroundTimeoutMs: number;
  readonly retryCooldownMs: number;
  readonly maxEntries?: number;
}

interface AdrhCacheEntry {
  readonly expiresAt: number;
  readonly value: IneStep5TableResult;
}

const VALID_MUN_FILTER_REGEX = /^19:\d+$/;
const DEFAULT_MAX_ENTRIES = 1_000;

export function createIneBaseAdrhFetcher(): AdrhFetcher {
  return async (_territorio, dpopMunFilter, signal): Promise<IneStep5TableResult | null> => {
    if (!VALID_MUN_FILTER_REGEX.test(dpopMunFilter)) {
      return null;
    }
    const url = `https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/30824?tv=${encodeURIComponent(dpopMunFilter)}&nult=2`;
    const response = await fetch(url, {
      signal,
      headers: { accept: 'application/json' },
    });
    if (!response.ok) {
      return null;
    }
    const payload: unknown = await response.json();
    if (!Array.isArray(payload) || payload.length === 0) {
      return null;
    }
    return {
      table_id: '30824',
      applied_filters: [dpopMunFilter],
      applied_period: 'nult=2',
      source: {
        operation_id: '353',
        operation_name: 'Atlas de distribución de renta de los hogares',
        table_id: '30824',
        table_name: 'Indicadores de renta media y mediana',
        url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=30824',
      },
      results: payload as readonly IneRawSeries[],
    };
  };
}

export class AdrhLoader {
  private readonly cache = new Map<string, AdrhCacheEntry>();
  private readonly inFlight = new Map<string, Promise<IneStep5TableResult | null>>();
  private readonly retryAfter = new Map<string, number>();
  private readonly maxEntries: number;

  constructor(
    private readonly fetcher: AdrhFetcher,
    private readonly options: AdrhLoaderOptions,
    private readonly logger: ErrorLogger,
  ) {
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
  }

  public getCached(codigoIne: string): IneStep5TableResult | null {
    const entry = this.cache.get(codigoIne);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
      this.cache.delete(codigoIne);
      return null;
    }
    return entry.value;
  }

  public startBackground(
    territorio: Territorio,
    dpopMunFilter: string,
  ): Promise<IneStep5TableResult | null> {
    const cached = this.getCached(territorio.codigoIne);
    if (cached) {
      return Promise.resolve(cached);
    }

    const existing = this.inFlight.get(territorio.codigoIne);
    if (existing) {
      return existing;
    }

    const blockedUntil = this.retryAfter.get(territorio.codigoIne) ?? 0;
    if (Date.now() < blockedUntil) {
      return Promise.resolve(null);
    }

    const task = this.executeFetch(territorio, dpopMunFilter).finally(() => {
      this.inFlight.delete(territorio.codigoIne);
    });
    this.inFlight.set(territorio.codigoIne, task);
    return task;
  }

  public async resolveWithinWait(
    territorio: Territorio,
    dpopMunFilter: string,
    waitMs: number,
  ): Promise<{
    results: readonly IneStep5TableResult[];
    trace: McpTraceEvent;
    partialNotice?: string;
  }> {
    const start = Date.now();
    const cached = this.getCached(territorio.codigoIne);
    if (cached) {
      return {
        results: [cached],
        trace: {
          step: 4,
          tool: 'ine_adrh_background (30824)',
          argsSummary: `municipio=${territorio.municipio} (${dpopMunFilter})`,
          durationMs: Date.now() - start,
          status: 'cached',
          detail: 'Datos ADRH (30824) servidos desde caché en segundo plano.',
        },
      };
    }

    const bgPromise = this.startBackground(territorio, dpopMunFilter);
    let waitTimer: ReturnType<typeof setTimeout> | undefined;
    const result = await Promise.race([
      bgPromise,
      new Promise<'pending'>((resolve) => {
        waitTimer = setTimeout(() => resolve('pending'), waitMs);
      }),
    ]).finally(() => {
      if (waitTimer !== undefined) clearTimeout(waitTimer);
    });

    if (result && result !== 'pending') {
      return {
        results: [result],
        trace: {
          step: 4,
          tool: 'ine_adrh_background (30824)',
          argsSummary: `municipio=${territorio.municipio} (${dpopMunFilter})`,
          durationMs: Date.now() - start,
          status: 'ok',
          detail: 'Datos ADRH (30824) descargados en segundo plano desde INEbase.',
        },
      };
    }

    return {
      results: [],
      trace: {
        step: 4,
        tool: 'ine_adrh_background (30824)',
        argsSummary: `municipio=${territorio.municipio} (${dpopMunFilter})`,
        durationMs: Date.now() - start,
        status: result === 'pending' ? 'cached' : 'error',
        detail:
          result === 'pending'
            ? 'Descarga de ADRH (30824) en curso en segundo plano; ficha parcial no cacheada como definitiva.'
            : 'No se pudo obtener ADRH (30824) desde INEbase; ficha parcial no cacheada como definitiva.',
      },
      partialNotice:
        'La tabla ADRH (30824) se está descargando en segundo plano desde INEbase; esta ficha parcial no se guarda como definitiva.',
    };
  }

  private async executeFetch(
    territorio: Territorio,
    dpopMunFilter: string,
  ): Promise<IneStep5TableResult | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.options.backgroundTimeoutMs);

    try {
      const result = await this.fetcher(territorio, dpopMunFilter, controller.signal);
      if (result && Array.isArray(result.results) && result.results.length > 0) {
        this.storeCache(territorio.codigoIne, result);
        this.retryAfter.delete(territorio.codigoIne);
        return result;
      }
      this.retryAfter.set(territorio.codigoIne, Date.now() + this.options.retryCooldownMs);
      return null;
    } catch (error) {
      this.retryAfter.set(territorio.codigoIne, Date.now() + this.options.retryCooldownMs);
      this.logger.warn('Descarga en segundo plano de ADRH (30824) fallida; se reintentará tras enfriamiento.', {
        codigoIne: territorio.codigoIne,
        detail: error instanceof Error ? error.message : String(error),
      });
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  private storeCache(codigoIne: string, value: IneStep5TableResult): void {
    if (this.cache.size >= this.maxEntries && !this.cache.has(codigoIne)) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(codigoIne, {
      expiresAt: Date.now() + this.options.cacheTtlSeconds * 1000,
      value,
    });
  }
}
