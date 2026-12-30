import type { ErrorLogger } from './ErrorLogger.js';

export interface MunicipalityIndexEntry {
  readonly Id?: number | string;
  readonly FK_Variable?: number | string;
  readonly Codigo?: string | number;
  readonly Nombre?: string;
}

export type MunicipalityIndexFetcher = (
  signal: AbortSignal,
) => Promise<readonly MunicipalityIndexEntry[] | null>;

export interface IneMunicipalityIndexOptions {
  readonly cacheTtlSeconds?: number;
  readonly timeoutMs?: number;
  readonly retryCooldownMs?: number;
}

const VALID_INE_CODE_REGEX = /^\d{5}$/;
const VALID_NUMERIC_ID_REGEX = /^\d+$/;
const DEFAULT_CACHE_TTL_SECONDS = 86_400;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_RETRY_COOLDOWN_MS = 60_000;

export function createIneBaseMunicipalityIndexFetcher(): MunicipalityIndexFetcher {
  return async (signal): Promise<readonly MunicipalityIndexEntry[] | null> => {
    const url = 'https://servicios.ine.es/wstempus/js/ES/VALORES_GRUPOSTABLA/29005/89616';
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
    return payload as readonly MunicipalityIndexEntry[];
  };
}

export class IneMunicipalityIndex {
  private map = new Map<string, string>();
  private expiresAt = 0;
  private retryAfter = 0;
  private inFlight: Promise<Map<string, string>> | null = null;
  private readonly cacheTtlMs: number;
  private readonly timeoutMs: number;
  private readonly retryCooldownMs: number;

  constructor(
    private readonly fetcher: MunicipalityIndexFetcher,
    options: IneMunicipalityIndexOptions,
    private readonly logger: ErrorLogger,
  ) {
    this.cacheTtlMs = (options.cacheTtlSeconds ?? DEFAULT_CACHE_TTL_SECONDS) * 1000;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.retryCooldownMs = options.retryCooldownMs ?? DEFAULT_RETRY_COOLDOWN_MS;
  }

  public async warmup(): Promise<void> {
    try {
      await this.ensureLoaded();
    } catch {
      // Fail-safe: resolveFilter retries after cooldown.
    }
  }

  public async resolveFilter(codigoIne: string): Promise<string | undefined> {
    const normalizedCode = codigoIne.trim();
    if (!VALID_INE_CODE_REGEX.test(normalizedCode)) {
      return undefined;
    }
    const index = await this.ensureLoaded();
    return index.get(normalizedCode);
  }

  private async ensureLoaded(): Promise<Map<string, string>> {
    const now = Date.now();
    if (this.map.size > 0 && this.expiresAt > now) {
      return this.map;
    }
    if (this.inFlight) {
      return this.inFlight;
    }
    if (now < this.retryAfter) {
      return this.map;
    }

    const promise = this.loadIndex().finally(() => {
      this.inFlight = null;
    });
    this.inFlight = promise;
    return promise;
  }

  private async loadIndex(): Promise<Map<string, string>> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const entries = await this.fetcher(controller.signal);
      if (!entries || entries.length === 0) {
        this.retryAfter = Date.now() + this.retryCooldownMs;
        return this.map;
      }

      const next = new Map<string, string>();
      for (const entry of entries) {
        if (Number(entry.FK_Variable) !== 19) continue;
        const code = String(entry.Codigo ?? '').trim();
        const id = String(entry.Id ?? '').trim();
        if (VALID_INE_CODE_REGEX.test(code) && VALID_NUMERIC_ID_REGEX.test(id)) {
          next.set(code, `19:${id}`);
        }
      }

      if (next.size === 0) {
        this.retryAfter = Date.now() + this.retryCooldownMs;
        return this.map;
      }

      this.map = next;
      this.expiresAt = Date.now() + this.cacheTtlMs;
      this.retryAfter = 0;
      return this.map;
    } catch (error) {
      this.retryAfter = Date.now() + this.retryCooldownMs;
      this.logger.warn('No se pudo cargar el índice municipal INE (29005/89616); se reintentará tras enfriamiento.', {
        detail: error instanceof Error ? error.message : String(error),
      });
      return this.map;
    } finally {
      clearTimeout(timer);
    }
  }
}
