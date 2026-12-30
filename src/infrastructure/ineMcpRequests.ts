import type { DataMode, FichaZonaInmobiliaria, McpTraceEvent, Territorio } from '../domain/types.js';
import { selectBestValue, toTvFilter, type IneRawValue } from './ineMcpParser.js';
import type { McpSessionLike } from './StdioMcpSession.js';

export interface Step4ResultItem {
  readonly table_id?: string;
  readonly group_id?: string;
  readonly values?: readonly IneRawValue[];
  readonly selected_values?: readonly IneRawValue[];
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

export const INIT_OPERATION_ARGS = {
  params: { queries: ['renta hogares', 'padron', 'precios vivienda', 'transmision derechos', 'hipotecas'] },
};

export const INIT_TABLES_ARGS = {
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
};

export const INIT_GROUPS_ARGS = {
  params: {
    requests: [
      { table_id: '30824' },
      { table_id: '29005' },
      { table_id: '80270' },
      { table_id: '6150' },
      { table_id: '76317' },
    ],
  },
};

export async function runSessionInitSteps(
  client: McpSessionLike,
  withTimeout: <T>(promise: Promise<T>, label: string) => Promise<T>,
): Promise<McpTraceEvent[]> {
  const traces: McpTraceEvent[] = [];

  const s1 = Date.now();
  await withTimeout(
    client.callTool({ name: 'ine_select_operation', arguments: INIT_OPERATION_ARGS }),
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
  await withTimeout(
    client.callTool({ name: 'ine_select_multiple_tables', arguments: INIT_TABLES_ARGS }),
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
  await withTimeout(
    client.callTool({ name: 'ine_select_multiple_table_groups', arguments: INIT_GROUPS_ARGS }),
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

  return traces;
}

export function buildDegradedDossier(
  territorio: Territorio,
  dataMode: DataMode,
  trazasMcp: readonly McpTraceEvent[],
): FichaZonaInmobiliaria {
  return {
    territorio,
    generatedAt: new Date().toISOString(),
    dataMode,
    status: 'degraded',
    resumenEjecutivo: `No se pudo obtener respuesta del servidor MCP del INE para ${territorio.municipio}. No se muestran cifras inventadas.`,
    indicadores: [],
    trazasMcp,
    aviso:
      'Servidor es-ine/mcp no disponible o tiempo de espera agotado. Revisa el Inspector MCP para el detalle exacto.',
  };
}

export function buildAdrhStep4Requests(territorio: Territorio) {
  return [
    { table_id: '30824', group_id: '90487', queries: [territorio.municipio, territorio.codigoIne], top_n: 8 },
    { table_id: '30824', group_id: '90489', queries: ['Renta neta media', 'Mediana de la renta por unidad de consumo'], top_n: 8 },
  ];
}

export function buildFastStep4Requests(territorio: Territorio) {
  return [
    { table_id: '29005', group_id: '89616', queries: [territorio.codigoIne, territorio.municipio], top_n: 12 },
    { table_id: '29005', group_id: '89617', queries: ['Total'], top_n: 5 },
    { table_id: '80270', group_id: '162331', queries: [territorio.comunidadAutonoma], top_n: 5 },
    { table_id: '80270', group_id: '162332', queries: ['General'], top_n: 5 },
    { table_id: '80270', group_id: '162333', queries: ['Índice', 'Variación anual'], top_n: 5 },
    { table_id: '6150', group_id: '55163', queries: [territorio.provincia], top_n: 5 },
    { table_id: '6150', group_id: '55164', queries: ['General'], top_n: 5 },
    { table_id: '76317', group_id: '156373', queries: ['Viviendas'], top_n: 5 },
    { table_id: '76317', group_id: '156374', queries: ['Número de hipotecas'], top_n: 5 },
    { table_id: '76317', group_id: '156375', queries: [territorio.provincia], top_n: 5 },
  ];
}

export function buildStep4Requests(territorio: Territorio) {
  return [...buildAdrhStep4Requests(territorio), ...buildFastStep4Requests(territorio)];
}

const VALID_MUN_FILTER_REGEX = /^19:\d+$/;

export function buildStep5Requests(
  territorio: Territorio,
  step4Results: readonly Step4ResultItem[],
  resolvedMunFilter?: string,
): Array<{ table_id: string; tv: string[]; nult: number }> {
  const getVals = (tableId: string, groupId: string): readonly IneRawValue[] => {
    const found = step4Results.find(
      (item) => String(item.table_id) === tableId && String(item.group_id) === groupId,
    );
    return found?.values ?? found?.selected_values ?? [];
  };

  const validResolvedMun =
    resolvedMunFilter && VALID_MUN_FILTER_REGEX.test(resolvedMunFilter) ? resolvedMunFilter : undefined;
  const requests: Array<{ table_id: string; tv: string[]; nult: number }> = [];

  const adrhMun =
    validResolvedMun ??
    toTvFilter(selectBestValue(getVals('30824', '90487'), territorio.municipio, 19, territorio.codigoIne));
  const adrhInds = getVals('30824', '90489')
    .map((v) => toTvFilter(v))
    .filter((v): v is string => Boolean(v));
  if (adrhMun && adrhInds.length > 0) {
    requests.push({ table_id: '30824', tv: [adrhMun, ...adrhInds], nult: 2 });
  }

  const dpopMun =
    validResolvedMun ??
    toTvFilter(selectBestValue(getVals('29005', '89616'), territorio.municipio, 19, territorio.codigoIne));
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
