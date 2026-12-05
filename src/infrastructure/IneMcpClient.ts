import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { buildExecutiveSummary } from '../domain/metrics.js';
import type {
  FichaZonaInmobiliaria,
  HealthStatus,
  IndicadorOficial,
  IneDataClient,
  McpTraceEvent,
  Territorio,
} from '../domain/types.js';
import type { ErrorLogger } from './ErrorLogger.js';

export interface IneMcpClientConfig {
  readonly command: string;
  readonly args: readonly string[];
  readonly httpUrl?: string;
  readonly timeoutMs: number;
  readonly cacheTtlSeconds: number;
}

interface CacheEntry {
  readonly expiresAt: number;
  readonly value: FichaZonaInmobiliaria;
}

interface McpToolResponseText {
  readonly type: string;
  readonly text?: string;
}

export function extractJsonFromToolResult(result: unknown): Record<string, unknown> | null {
  if (!result || typeof result !== 'object' || !('content' in result)) {
    return null;
  }
  const content = (result as { content?: unknown }).content;
  if (!Array.isArray(content)) {
    return null;
  }
  const textBlock = content.find(
    (item): item is McpToolResponseText =>
      typeof item === 'object' && item !== null && 'text' in item && typeof item.text === 'string',
  );
  if (!textBlock?.text) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(textBlock.text);
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export class IneMcpClient implements IneDataClient {
  public readonly mode = 'mcp' as const;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    private readonly config: IneMcpClientConfig,
    private readonly logger: ErrorLogger,
  ) {}

  public async healthCheck(): Promise<HealthStatus> {
    const target = this.config.httpUrl
      ? `Streamable HTTP (${this.config.httpUrl})`
      : `stdio (${this.config.command} ${this.config.args.join(' ')})`;
    return {
      ok: true,
      mode: this.mode,
      detail: `Cliente MCP oficial preparado hacia es-ine/mcp vía ${target}.`,
    };
  }

  public async getDossier(territorio: Territorio): Promise<FichaZonaInmobiliaria> {
    const cached = this.cache.get(territorio.codigoIne);
    if (cached && cached.expiresAt > Date.now()) {
      const cachedTraces = cached.value.trazasMcp.map((trace) => ({
        ...trace,
        status: 'cached' as const,
      }));
      return {
        ...cached.value,
        generatedAt: new Date().toISOString(),
        trazasMcp: cachedTraces,
      };
    }

    const trazas: McpTraceEvent[] = [];
    const client = new Client(
      { name: 'pulso-ine-mcp', version: '0.1.0' },
      { capabilities: {} },
    );

    const transport = this.createTransport();

    try {
      await this.withTimeout(client.connect(transport), 'connect');

      const step1Start = Date.now();
      const opResult = await this.withTimeout(
        client.callTool({
          name: 'ine_select_operation',
          arguments: {
            params: {
              queries: ['renta hogares', 'padron', 'precios vivienda', 'transmision derechos', 'hipotecas'],
            },
          },
        }),
        'ine_select_operation',
      );
      const parsedOp = extractJsonFromToolResult(opResult);
      trazas.push({
        step: 1,
        tool: 'ine_select_operation',
        argsSummary: 'queries=["renta hogares","padron","precios vivienda","transmision derechos","hipotecas"]',
        durationMs: Date.now() - step1Start,
        status: parsedOp ? 'ok' : 'error',
        detail: parsedOp
          ? 'Catálogo oficial consultado en vivo vía servidor MCP del INE.'
          : 'Respuesta no estructurada del servidor MCP.',
      });

      const step2Start = Date.now();
      const tablesResult = await this.withTimeout(
        client.callTool({
          name: 'ine_select_multiple_tables',
          arguments: {
            params: {
              operations: [
                { operation_id: '353', queries: ['renta media', 'municipios'] },
                { operation_id: '22', queries: ['poblacion', 'municipios'] },
                { operation_id: '15', queries: ['comunidades autonomas', 'vivienda'] },
                { operation_id: '7', queries: ['viviendas', 'provincia'] },
                { operation_id: '40', queries: ['viviendas', 'provincia'] },
              ],
              top_n: 10,
            },
          },
        }),
        'ine_select_multiple_tables',
      );
      const parsedTables = extractJsonFromToolResult(tablesResult);
      trazas.push({
        step: 2,
        tool: 'ine_select_multiple_tables',
        argsSummary: 'operations=[353 (ADRH), 22 (DPOP), 15 (IPV), 7 (ETDP), 40 (HPT)]',
        durationMs: Date.now() - step2Start,
        status: parsedTables ? 'ok' : 'error',
        detail: parsedTables
          ? 'Tablas oficiales consultadas en paralelo desde INEbase.'
          : 'No se pudieron recuperar tablas del servidor MCP.',
      });

      const indicadores: IndicadorOficial[] = [];
      const dossier: FichaZonaInmobiliaria = {
        territorio,
        generatedAt: new Date().toISOString(),
        dataMode: this.mode,
        status: 'degraded',
        resumenEjecutivo: buildExecutiveSummary(territorio, indicadores),
        indicadores,
        trazasMcp: trazas,
        aviso:
          'Conexión MCP verificada hasta paso 2 (operaciones y tablas). El resolutor automático completo de variables y observaciones (pasos 3-5) se completará tras validar las tablas exactas con tu instancia local de es-ine/mcp.',
      };

      this.cache.set(territorio.codigoIne, {
        expiresAt: Date.now() + this.config.cacheTtlSeconds * 1000,
        value: dossier,
      });

      return dossier;
    } catch (error) {
      this.logger.error('Fallo al consultar el servidor MCP oficial del INE', error, {
        codigoIne: territorio.codigoIne,
      });
      trazas.push({
        step: trazas.length + 1,
        tool: 'mcp_connection',
        argsSummary: this.config.httpUrl ?? `${this.config.command} ${this.config.args.join(' ')}`,
        durationMs: 0,
        status: 'error',
        detail: error instanceof Error ? error.message : String(error),
      });

      return {
        territorio,
        generatedAt: new Date().toISOString(),
        dataMode: this.mode,
        status: 'degraded',
        resumenEjecutivo: `No se pudo conectar con el servidor MCP del INE para ${territorio.municipio}. No se muestran cifras inventadas.`,
        indicadores: [],
        trazasMcp: trazas,
        aviso:
          'Servidor es-ine/mcp no disponible en local. Verifica INE_MCP_COMMAND / INE_MCP_ARGS o usa INE_DATA_MODE=stub para demostración offline.',
      };
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  private createTransport(): StdioClientTransport | StreamableHTTPClientTransport {
    if (this.config.httpUrl) {
      return new StreamableHTTPClientTransport(new URL(this.config.httpUrl));
    }
    return new StdioClientTransport({
      command: this.config.command,
      args: [...this.config.args],
    });
  }

  private async withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Timeout (${this.config.timeoutMs} ms) en operación MCP '${label}'.`));
      }, this.config.timeoutMs);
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
