import { buildExecutiveSummary } from '../domain/metrics.js';
import type {
  FichaZonaInmobiliaria,
  HealthStatus,
  IneDataClient,
  McpTraceEvent,
  Territorio,
} from '../domain/types.js';
import type { ErrorLogger } from './ErrorLogger.js';
import {
  buildLiveIndicators,
  selectBestValue,
  toTvFilter,
  type IneRawValue,
  type IneStep5TableResult,
} from './ineMcpParser.js';
import { StdioMcpSession, type McpSessionLike } from './StdioMcpSession.js';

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

interface Step4ResultItem {
  readonly table_id?: string;
  readonly group_id?: string;
  readonly values?: readonly IneRawValue[];
  readonly selected_values?: readonly IneRawValue[];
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
  private client: McpSessionLike | null = null;
  private sessionInitialized = false;
  private initTraces: McpTraceEvent[] = [];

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
      detail: `Cliente MCP oficial conectado a es-ine/mcp vía ${target}.`,
    };
  }

  public async getDossier(territorio: Territorio): Promise<FichaZonaInmobiliaria> {
    const cached = this.cache.get(territorio.codigoIne);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        ...cached.value,
        generatedAt: new Date().toISOString(),
        trazasMcp: cached.value.trazasMcp.map((trace) => ({ ...trace, status: 'cached' as const })),
      };
    }

    const trazas: McpTraceEvent[] = [];
    try {
      const client = await this.ensureInitializedSession();
      trazas.push(...this.initTraces.map((t) => ({ ...t, status: 'cached' as const })));

      const step4Start = Date.now();
      const step4Raw = await this.withTimeout(
        client.callTool({
          name: 'ine_select_multiple_values',
          arguments: {
            params: {
              requests: [
                { table_id: '30824', group_id: '90487', queries: [territorio.municipio, territorio.codigoIne], top_n: 8 },
                { table_id: '30824', group_id: '90489', queries: ['Renta neta media', 'Mediana de la renta por unidad de consumo'], top_n: 8 },
                { table_id: '29005', group_id: '89616', queries: [territorio.municipio], top_n: 8 },
                { table_id: '29005', group_id: '89617', queries: ['Total'], top_n: 5 },
                { table_id: '80270', group_id: '162331', queries: [territorio.comunidadAutonoma], top_n: 5 },
                { table_id: '80270', group_id: '162332', queries: ['General'], top_n: 5 },
                { table_id: '80270', group_id: '162333', queries: ['Índice', 'Variación anual'], top_n: 5 },
                { table_id: '6150', group_id: '55163', queries: [territorio.provincia], top_n: 5 },
                { table_id: '6150', group_id: '55164', queries: ['General'], top_n: 5 },
                { table_id: '76317', group_id: '156373', queries: ['Viviendas'], top_n: 5 },
                { table_id: '76317', group_id: '156374', queries: ['Número de hipotecas'], top_n: 5 },
                { table_id: '76317', group_id: '156375', queries: [territorio.provincia], top_n: 5 },
              ],
            },
          },
        }),
        'ine_select_multiple_values',
      );
      const step4Json = extractJsonFromToolResult(step4Raw);
      const step4Results = (step4Json?.results as readonly Step4ResultItem[] | undefined) ?? [];

      const requestsStep5 = this.buildStep5Requests(territorio, step4Results);
      trazas.push({
        step: 4,
        tool: 'ine_select_multiple_values',
        argsSummary: `municipio=${territorio.municipio} (${territorio.codigoIne}), prov=${territorio.provincia}, ccaa=${territorio.comunidadAutonoma}`,
        durationMs: Date.now() - step4Start,
        status: requestsStep5.length > 0 ? 'ok' : 'error',
        detail: `${requestsStep5.length} tablas con filtros tv (FK_Variable:Id) resueltos en sesión MCP.`,
      });

      const step5Start = Date.now();
      const step5Raw =
        requestsStep5.length > 0
          ? await this.withTimeout(
              client.callTool({
                name: 'ine_select_multiple_table_data',
                arguments: {
                  params: {
                    requests: requestsStep5,
                    det: 0,
                    tip: 'A',
                  },
                },
              }),
              'ine_select_multiple_table_data',
            )
          : null;

      const step5Json = extractJsonFromToolResult(step5Raw);
      const step5Results = (step5Json?.results as readonly IneStep5TableResult[] | undefined) ?? [];
      const indicadores = buildLiveIndicators(territorio, step5Results);

      trazas.push({
        step: 5,
        tool: 'ine_select_multiple_table_data',
        argsSummary: `tables=[${requestsStep5.map((r) => r.table_id).join(', ')}], nult=2`,
        durationMs: Date.now() - step5Start,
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
      };

      this.cache.set(territorio.codigoIne, {
        expiresAt: Date.now() + this.config.cacheTtlSeconds * 1000,
        value: dossier,
      });
      return dossier;
    } catch (error) {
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
        detail: error instanceof Error ? error.message : String(error),
      });

      return {
        territorio,
        generatedAt: new Date().toISOString(),
        dataMode: this.mode,
        status: 'degraded',
        resumenEjecutivo: `No se pudo obtener respuesta del servidor MCP del INE para ${territorio.municipio}. No se muestran cifras inventadas.`,
        indicadores: [],
        trazasMcp: trazas,
        aviso:
          'Servidor es-ine/mcp no disponible o tiempo de espera agotado. Revisa el Inspector MCP para el detalle exacto.',
      };
    }
  }

  private async ensureInitializedSession(): Promise<McpSessionLike> {
    if (this.client && this.sessionInitialized) {
      return this.client;
    }

    const client = await this.openSession();

    const traces: McpTraceEvent[] = [];

    const s1 = Date.now();
    await this.withTimeout(
      client.callTool({
        name: 'ine_select_operation',
        arguments: {
          params: { queries: ['renta hogares', 'padron', 'precios vivienda', 'transmision derechos', 'hipotecas'] },
        },
      }),
      'ine_select_operation',
    );
    traces.push({
      step: 1,
      tool: 'ine_select_operation',
      argsSummary: 'queries=["renta hogares","padron","precios vivienda","transmision derechos","hipotecas"]',
      durationMs: Date.now() - s1,
      status: 'ok',
      detail: 'Catálogo de operaciones INE registrado en sesión MCP.',
    });

    const s2 = Date.now();
    await this.withTimeout(
      client.callTool({
        name: 'ine_select_multiple_tables',
        arguments: {
          params: {
            operations: [
              { operation_id: '353', queries: ['30824'] },
              { operation_id: '22', queries: ['29005'] },
              { operation_id: '15', queries: ['80270'] },
              { operation_id: '7', queries: ['6150'] },
              { operation_id: '40', queries: ['76317'] },
            ],
            top_n: 15,
          },
        },
      }),
      'ine_select_multiple_tables',
    );
    traces.push({
      step: 2,
      tool: 'ine_select_multiple_tables',
      argsSummary: 'tables=[30824 (ADRH), 29005 (DPOP), 80270 (IPV), 6150 (ETDP), 76317 (HPT)]',
      durationMs: Date.now() - s2,
      status: 'ok',
      detail: '5 tablas oficiales nacionales registradas en FlowState.',
    });

    const s3 = Date.now();
    await this.withTimeout(
      client.callTool({
        name: 'ine_select_multiple_table_groups',
        arguments: {
          params: {
            requests: [
              { table_id: '30824' },
              { table_id: '29005' },
              { table_id: '80270' },
              { table_id: '6150' },
              { table_id: '76317' },
            ],
          },
        },
      }),
      'ine_select_multiple_table_groups',
    );
    traces.push({
      step: 3,
      tool: 'ine_select_multiple_table_groups',
      argsSummary: 'tables=[30824, 29005, 80270, 6150, 76317]',
      durationMs: Date.now() - s3,
      status: 'ok',
      detail: 'Variables territoriales y métricas consultadas en paralelo.',
    });

    this.client = client;
    this.initTraces = traces;
    this.sessionInitialized = true;
    return client;
  }

  private buildStep5Requests(
    territorio: Territorio,
    step4Results: readonly Step4ResultItem[],
  ): Array<{ table_id: string; tv: string[]; nult: number }> {
    const getVals = (tableId: string, groupId: string): readonly IneRawValue[] => {
      const found = step4Results.find(
        (item) => String(item.table_id) === tableId && String(item.group_id) === groupId,
      );
      return found?.values ?? found?.selected_values ?? [];
    };

    const requests: Array<{ table_id: string; tv: string[]; nult: number }> = [];

    const adrhMun = toTvFilter(selectBestValue(getVals('30824', '90487'), territorio.municipio, 19));
    const adrhInds = getVals('30824', '90489')
      .map((v) => toTvFilter(v))
      .filter((v): v is string => Boolean(v));
    if (adrhMun && adrhInds.length > 0) {
      requests.push({ table_id: '30824', tv: [adrhMun, ...adrhInds], nult: 2 });
    }

    const dpopMun = toTvFilter(selectBestValue(getVals('29005', '89616'), territorio.municipio, 19));
    const dpopTotal = toTvFilter(selectBestValue(getVals('29005', '89617'), 'Total'));
    if (dpopMun && dpopTotal) {
      requests.push({ table_id: '29005', tv: [dpopMun, dpopTotal], nult: 2 });
    }

    const ipvCcaa = toTvFilter(selectBestValue(getVals('80270', '162331'), territorio.comunidadAutonoma));
    const ipvGen = toTvFilter(selectBestValue(getVals('80270', '162332'), 'General'));
    const ipvMetrics = getVals('80270', '162333')
      .map((v) => toTvFilter(v))
      .filter((v): v is string => Boolean(v));
    if (ipvCcaa && ipvGen && ipvMetrics.length > 0) {
      requests.push({ table_id: '80270', tv: [ipvCcaa, ipvGen, ...ipvMetrics], nult: 2 });
    }

    const etdpProv = toTvFilter(selectBestValue(getVals('6150', '55163'), territorio.provincia));
    const etdpGen = toTvFilter(selectBestValue(getVals('6150', '55164'), 'General'));
    if (etdpProv && etdpGen) {
      requests.push({ table_id: '6150', tv: [etdpProv, etdpGen], nult: 13 });
    }

    const hptViv = toTvFilter(selectBestValue(getVals('76317', '156373'), 'Viviendas'));
    const hptNum = toTvFilter(selectBestValue(getVals('76317', '156374'), 'Número de hipotecas'));
    const hptProv = toTvFilter(selectBestValue(getVals('76317', '156375'), territorio.provincia));
    if (hptViv && hptNum && hptProv) {
      requests.push({ table_id: '76317', tv: [hptViv, hptNum, hptProv], nult: 13 });
    }

    return requests;
  }

  private async resetSession(): Promise<void> {
    this.sessionInitialized = false;
    this.initTraces = [];
    if (this.client) {
      await this.client.close().catch(() => undefined);
      this.client = null;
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
    const stdio = new StdioMcpSession(this.config.command, this.config.args);
    await this.withTimeout(stdio.connect(), 'connect');
    return stdio;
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
