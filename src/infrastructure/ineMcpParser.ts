import { computeVariationPct, formatSpanishNumber } from '../domain/metrics.js';
import type { AmbitoIndicador, IndicadorOficial, Territorio } from '../domain/types.js';

export interface IneRawValue {
  readonly Id?: number | string;
  readonly FK_Variable?: number | string;
  readonly Nombre?: string;
}

export interface IneRawDataPoint {
  readonly Anyo?: number;
  readonly T3_Periodo?: string;
  readonly Valor?: number | null;
}

export interface IneRawSeries {
  readonly Nombre?: string;
  readonly Data?: readonly IneRawDataPoint[];
}

export interface IneStep5TableResult {
  readonly table_id?: string;
  readonly error?: string;
  readonly applied_filters?: readonly string[];
  readonly applied_period?: string;
  readonly source?: {
    readonly operation_id?: string;
    readonly operation_name?: string;
    readonly table_id?: string;
    readonly table_name?: string;
    readonly url?: string;
  };
  readonly results?: readonly IneRawSeries[];
}

export function normalizeIneName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function selectBestValue(
  values: readonly IneRawValue[],
  targetName: string,
  preferredFkVariable?: number,
): IneRawValue | undefined {
  const candidates =
    preferredFkVariable !== undefined
      ? values.filter((v) => Number(v.FK_Variable) === preferredFkVariable)
      : [...values];
  const pool = candidates.length > 0 ? candidates : values;
  if (pool.length === 0) return undefined;

  const target = normalizeIneName(targetName);
  const exact = pool.find((v) => normalizeIneName(v.Nombre ?? '') === target);
  if (exact) return exact;

  const targetParts = target.split('/').map((part) => part.trim()).filter(Boolean);
  const byAlias = pool.find((v) => {
    const norm = normalizeIneName(v.Nombre ?? '');
    return targetParts.some((part) => norm === part || norm.includes(part));
  });
  return byAlias ?? pool[0];
}

export function toTvFilter(val: IneRawValue | undefined): string | undefined {
  if (!val || val.FK_Variable === undefined || val.Id === undefined) {
    return undefined;
  }
  return `${String(val.FK_Variable)}:${String(val.Id)}`;
}

export function formatInePeriod(point: IneRawDataPoint | undefined): string {
  if (!point || point.Anyo === undefined) return 'Último dato publicado';
  const per = point.T3_Periodo?.trim();
  if (!per || per === 'A') return `${point.Anyo}`;
  return `${per} ${point.Anyo}`;
}

function parseTableSeriesIndicator(
  tableResult: IneStep5TableResult | undefined,
  config: {
    readonly id: string;
    readonly ambito: AmbitoIndicador;
    readonly titulo: string;
    readonly operationId: string;
    readonly operationCode: string;
    readonly operationName: string;
    readonly tableId: string;
    readonly tableName: string;
    readonly unidad: string;
    readonly decimals: number;
    readonly suffix: string;
    readonly seriesMatcher?: (nombre: string) => boolean;
  },
): IndicadorOficial | undefined {
  if (!tableResult || tableResult.error || !Array.isArray(tableResult.results)) {
    return undefined;
  }
  const series = config.seriesMatcher
    ? tableResult.results.find((s) => config.seriesMatcher?.(normalizeIneName(s.Nombre ?? '')) ?? false)
    : tableResult.results[0];

  const points: readonly IneRawDataPoint[] = (series?.Data ?? []).filter(
    (p: IneRawDataPoint) => typeof p.Valor === 'number',
  );
  const latest = points[0];
  if (!latest || typeof latest.Valor !== 'number') {
    return undefined;
  }
  const latestYear = latest.Anyo;
  const samePeriodLastYear =
    latestYear !== undefined
      ? points.find(
          (p: IneRawDataPoint) => p.Anyo === latestYear - 1 && p.T3_Periodo === latest.T3_Periodo,
        )
      : undefined;
  const prev =
    samePeriodLastYear ??
    (latest.T3_Periodo === 'A' || latest.T3_Periodo === undefined ? points[1] : undefined);
  const variation =
    prev && typeof prev.Valor === 'number' ? computeVariationPct(latest.Valor, prev.Valor) : undefined;

  return {
    id: config.id,
    ambito: config.ambito,
    titulo: config.titulo,
    valor: latest.Valor,
    valorFormateado: `${formatSpanishNumber(latest.Valor, config.decimals)}${config.suffix}`,
    unidad: config.unidad,
    ...(variation !== undefined ? { variacionAnualPct: variation } : {}),
    periodo: formatInePeriod(latest),
    fuente: {
      operationId: tableResult.source?.operation_id ?? config.operationId,
      operationCode: config.operationCode,
      operationName: tableResult.source?.operation_name ?? config.operationName,
      tableId: tableResult.source?.table_id ?? config.tableId,
      tableName: tableResult.source?.table_name ?? config.tableName,
      url: tableResult.source?.url ?? `https://www.ine.es/jaxiT3/Tabla.htm?t=${config.tableId}`,
      appliedFilters: tableResult.applied_filters ?? [],
      period: tableResult.applied_period ?? 'nult=2',
    },
  };
}

export function buildLiveIndicators(
  territorio: Territorio,
  tableResults: readonly IneStep5TableResult[],
): IndicadorOficial[] {
  const byTable = new Map<string, IneStep5TableResult>();
  for (const item of tableResults) {
    if (item.table_id) {
      byTable.set(String(item.table_id), item);
    }
  }

  const indicadores: IndicadorOficial[] = [];
  const pushIf = (ind: IndicadorOficial | undefined): void => {
    if (ind) indicadores.push(ind);
  };

  pushIf(
    parseTableSeriesIndicator(byTable.get('30824'), {
      id: 'adrh-renta-persona',
      ambito: 'municipio',
      titulo: 'Renta neta media por persona',
      operationId: '353',
      operationCode: 'ADRH',
      operationName: 'Atlas de distribución de renta de los hogares',
      tableId: '30824',
      tableName: 'Indicadores de renta media y mediana',
      unidad: '€/año',
      decimals: 0,
      suffix: ' €',
      seriesMatcher: (name) => name.includes('renta neta media por persona'),
    }),
  );

  pushIf(
    parseTableSeriesIndicator(byTable.get('30824'), {
      id: 'adrh-mediana-uc',
      ambito: 'municipio',
      titulo: 'Mediana de la renta por unidad de consumo (OCDE)',
      operationId: '353',
      operationCode: 'ADRH',
      operationName: 'Atlas de distribución de renta de los hogares',
      tableId: '30824',
      tableName: 'Indicadores de renta media y mediana',
      unidad: '€/año (mediana ajustada)',
      decimals: 0,
      suffix: ' €',
      seriesMatcher: (name) => name.includes('mediana de la renta por unidad de consumo'),
    }),
  );

  pushIf(
    parseTableSeriesIndicator(byTable.get('30824'), {
      id: 'adrh-renta-hogar',
      ambito: 'municipio',
      titulo: 'Renta neta media por hogar (dato estadístico)',
      operationId: '353',
      operationCode: 'ADRH',
      operationName: 'Atlas de distribución de renta de los hogares',
      tableId: '30824',
      tableName: 'Indicadores de renta media y mediana',
      unidad: '€/año',
      decimals: 0,
      suffix: ' €',
      seriesMatcher: (name) => name.includes('renta neta media por hogar'),
    }),
  );

  pushIf(
    parseTableSeriesIndicator(byTable.get('29005'), {
      id: 'dpop-poblacion',
      ambito: 'municipio',
      titulo: 'Población oficial (Padrón Municipal)',
      operationId: '22',
      operationCode: 'DPOP',
      operationName: 'Cifras Oficiales de Población de los Municipios Españoles',
      tableId: '29005',
      tableName: 'Cifras oficiales del padrón por municipio',
      unidad: 'habitantes',
      decimals: 0,
      suffix: ' hab.',
    }),
  );

  const ipvTable = byTable.get('80270');
  const ipvIndice = parseTableSeriesIndicator(ipvTable, {
    id: 'ipv-general',
    ambito: 'ccaa',
    titulo: `Índice de Precios de la Vivienda (IPV) — ${territorio.comunidadAutonoma}`,
    operationId: '15',
    operationCode: 'IPV',
    operationName: 'Índice de Precios de la Vivienda (IPV)',
    tableId: '80270',
    tableName: 'Índices por CCAA: general, vivienda nueva y de segunda mano',
    unidad: 'Índice',
    decimals: 1,
    suffix: '',
    seriesMatcher: (name) => name.includes('indice') && !name.includes('variacion'),
  });
  const ipvVarSeries = ipvTable?.results?.find((s) =>
    normalizeIneName(s.Nombre ?? '').includes('variacion anual'),
  );
  const ipvVarVal = ipvVarSeries?.Data?.find((p) => typeof p.Valor === 'number')?.Valor;
  if (ipvIndice) {
    indicadores.push(
      typeof ipvVarVal === 'number'
        ? { ...ipvIndice, variacionAnualPct: Math.round(ipvVarVal * 10) / 10 }
        : ipvIndice,
    );
  }

  pushIf(
    parseTableSeriesIndicator(byTable.get('6150'), {
      id: 'etdp-compraventas',
      ambito: 'provincia',
      titulo: `Compraventas de vivienda (Provincia de ${territorio.provincia})`,
      operationId: '7',
      operationCode: 'ETDP',
      operationName: 'Estadística de Transmisión de Derechos de la Propiedad',
      tableId: '6150',
      tableName: 'Compraventa de viviendas según régimen y estado',
      unidad: 'operaciones/mes',
      decimals: 0,
      suffix: ' ops.',
    }),
  );

  pushIf(
    parseTableSeriesIndicator(byTable.get('76317'), {
      id: 'hpt-hipotecas',
      ambito: 'provincia',
      titulo: `Hipotecas sobre viviendas (Provincia de ${territorio.provincia})`,
      operationId: '40',
      operationCode: 'HPT',
      operationName: 'Estadística de Hipotecas',
      tableId: '76317',
      tableName: 'Hipotecas constituidas sobre el total de fincas por naturaleza y provincia',
      unidad: 'hipotecas/mes',
      decimals: 0,
      suffix: ' hip.',
    }),
  );

  return indicadores;
}
