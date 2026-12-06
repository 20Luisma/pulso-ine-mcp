import { buildExecutiveSummary, formatSpanishNumber } from '../domain/metrics.js';
import type {
  FichaZonaInmobiliaria,
  HealthStatus,
  IndicadorOficial,
  IneDataClient,
  McpTraceEvent,
  Territorio,
} from '../domain/types.js';

interface StubTerritoryMetrics {
  readonly rentaPersona: number;
  readonly rentaHogar: number;
  readonly poblacion: number;
  readonly poblacionVarPct: number;
  readonly ipvIndice: number;
  readonly ipvVarPct: number;
  readonly compraventasMes: number;
  readonly compraventasVarPct: number;
  readonly hipotecasMes: number;
  readonly hipotecasVarPct: number;
}

const STUB_METRICS_BY_CODE: Readonly<Record<string, StubTerritoryMetrics>> = {
  '28079': {
    rentaPersona: 18480,
    rentaHogar: 44910,
    poblacion: 3416771,
    poblacionVarPct: 1.8,
    ipvIndice: 168.4,
    ipvVarPct: 8.6,
    compraventasMes: 7420,
    compraventasVarPct: 6.2,
    hipotecasMes: 5890,
    hipotecasVarPct: 7.4,
  },
  '28115': {
    rentaPersona: 29258,
    rentaHogar: 85323,
    poblacion: 89378,
    poblacionVarPct: 1.1,
    ipvIndice: 168.4,
    ipvVarPct: 8.6,
    compraventasMes: 7420,
    compraventasVarPct: 6.2,
    hipotecasMes: 5890,
    hipotecasVarPct: 7.4,
  },
  '08019': {
    rentaPersona: 18120,
    rentaHogar: 42380,
    poblacion: 1702547,
    poblacionVarPct: 1.4,
    ipvIndice: 159.2,
    ipvVarPct: 7.3,
    compraventasMes: 5980,
    compraventasVarPct: 5.1,
    hipotecasMes: 4720,
    hipotecasVarPct: 6.1,
  },
  '46250': {
    rentaPersona: 15290,
    rentaHogar: 35640,
    poblacion: 825948,
    poblacionVarPct: 2.1,
    ipvIndice: 152.8,
    ipvVarPct: 9.1,
    compraventasMes: 3890,
    compraventasVarPct: 8.4,
    hipotecasMes: 2640,
    hipotecasVarPct: 8.9,
  },
  '29067': {
    rentaPersona: 13640,
    rentaHogar: 33920,
    poblacion: 591637,
    poblacionVarPct: 1.5,
    ipvIndice: 161.3,
    ipvVarPct: 9.4,
    compraventasMes: 3420,
    compraventasVarPct: 4.8,
    hipotecasMes: 2150,
    hipotecasVarPct: 5.3,
  },
};

const DEFAULT_METRICS: StubTerritoryMetrics = {
  rentaPersona: 14850,
  rentaHogar: 35200,
  poblacion: 315400,
  poblacionVarPct: 1.2,
  ipvIndice: 154.6,
  ipvVarPct: 7.8,
  compraventasMes: 2180,
  compraventasVarPct: 5.4,
  hipotecasMes: 1520,
  hipotecasVarPct: 6.0,
};

export class StubIneDataClient implements IneDataClient {
  public readonly mode = 'stub' as const;

  public async healthCheck(): Promise<HealthStatus> {
    return {
      ok: true,
      mode: this.mode,
      detail: 'Modo determinista local (stub) activo para pruebas y demostración sin red.',
    };
  }

  public async getDossier(territorio: Territorio): Promise<FichaZonaInmobiliaria> {
    const m = STUB_METRICS_BY_CODE[territorio.codigoIne] ?? DEFAULT_METRICS;

    const indicadores: IndicadorOficial[] = [
      {
        id: 'adrh-renta-persona',
        ambito: 'municipio',
        titulo: 'Renta neta media por persona',
        valor: m.rentaPersona,
        valorFormateado: `${formatSpanishNumber(m.rentaPersona)} €`,
        unidad: '€/año',
        periodo: 'Último ejercicio publicado (ADRH)',
        fuente: {
          operationId: '353',
          operationCode: 'ADRH',
          operationName: 'Atlas de distribución de renta de los hogares',
          tableId: '30824',
          tableName: 'Indicadores de renta media y mediana por municipios',
          url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=30824',
          appliedFilters: [`municipio:${territorio.codigoIne}`],
          period: 'nult=1',
        },
      },
      {
        id: 'adrh-mediana-uc',
        ambito: 'municipio',
        titulo: 'Mediana de la renta por unidad de consumo (OCDE)',
        valor: Math.round(m.rentaPersona * 1.15),
        valorFormateado: `${formatSpanishNumber(Math.round(m.rentaPersona * 1.15))} €`,
        unidad: '€/año (mediana ajustada)',
        periodo: 'Último ejercicio publicado (ADRH)',
        fuente: {
          operationId: '353',
          operationCode: 'ADRH',
          operationName: 'Atlas de distribución de renta de los hogares',
          tableId: '30824',
          tableName: 'Indicadores de renta media y mediana',
          url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=30824',
          appliedFilters: [`municipio:${territorio.codigoIne}`],
          period: 'nult=1',
        },
      },
      {
        id: 'adrh-renta-hogar',
        ambito: 'municipio',
        titulo: 'Renta neta media por hogar (dato estadístico)',
        valor: m.rentaHogar,
        valorFormateado: `${formatSpanishNumber(m.rentaHogar)} €`,
        unidad: '€/año',
        periodo: 'Último ejercicio publicado (ADRH)',
        fuente: {
          operationId: '353',
          operationCode: 'ADRH',
          operationName: 'Atlas de distribución de renta de los hogares',
          tableId: '30824',
          tableName: 'Indicadores de renta media y mediana por municipios',
          url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=30824',
          appliedFilters: [`municipio:${territorio.codigoIne}`],
          period: 'nult=1',
        },
      },
      {
        id: 'dpop-poblacion',
        ambito: 'municipio',
        titulo: 'Población oficial (Padrón Municipal)',
        valor: m.poblacion,
        valorFormateado: `${formatSpanishNumber(m.poblacion)} hab.`,
        unidad: 'habitantes',
        variacionAnualPct: m.poblacionVarPct,
        periodo: 'Revisión anual del Padrón',
        fuente: {
          operationId: '22',
          operationCode: 'DPOP',
          operationName: 'Cifras Oficiales de Población de los Municipios Españoles',
          tableId: '29005',
          tableName: 'Población por municipios y sexo',
          url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=29005',
          appliedFilters: [`municipio:${territorio.codigoIne}`],
          period: 'nult=2',
        },
      },
      {
        id: 'ipv-general',
        ambito: 'ccaa',
        titulo: `Índice de Precios de la Vivienda (IPV) — ${territorio.comunidadAutonoma}`,
        valor: m.ipvIndice,
        valorFormateado: formatSpanishNumber(m.ipvIndice, 1),
        unidad: 'Índice (base 2015=100)',
        variacionAnualPct: m.ipvVarPct,
        periodo: 'Último trimestre publicado',
        fuente: {
          operationId: '15',
          operationCode: 'IPV',
          operationName: 'Índice de Precios de la Vivienda (IPV)',
          tableId: '25171',
          tableName: 'Índices y tasas por CCAA: general, vivienda nueva y de segunda mano',
          url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=25171',
          appliedFilters: [`ccaa:${territorio.comunidadAutonoma}`],
          period: 'nult=4',
        },
      },
      {
        id: 'etdp-compraventas',
        ambito: 'provincia',
        titulo: `Compraventas de vivienda (Provincia de ${territorio.provincia})`,
        valor: m.compraventasMes,
        valorFormateado: `${formatSpanishNumber(m.compraventasMes)} ops.`,
        unidad: 'operaciones/mes',
        variacionAnualPct: m.compraventasVarPct,
        periodo: 'Último mes publicado',
        fuente: {
          operationId: '7',
          operationCode: 'ETDP',
          operationName: 'Estadística de Transmisión de Derechos de la Propiedad',
          tableId: '6150',
          tableName: 'Compraventa de viviendas por provincia y régimen',
          url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=6150',
          appliedFilters: [`provincia:${territorio.provincia}`],
          period: 'nult=2',
        },
      },
      {
        id: 'hpt-hipotecas',
        ambito: 'provincia',
        titulo: `Hipotecas sobre viviendas (Provincia de ${territorio.provincia})`,
        valor: m.hipotecasMes,
        valorFormateado: `${formatSpanishNumber(m.hipotecasMes)} hip.`,
        unidad: 'hipotecas/mes',
        variacionAnualPct: m.hipotecasVarPct,
        periodo: 'Último mes publicado',
        fuente: {
          operationId: '40',
          operationCode: 'HPT',
          operationName: 'Estadística de Hipotecas',
          tableId: '24455',
          tableName: 'Hipotecas constituidas sobre viviendas por provincias',
          url: 'https://www.ine.es/jaxiT3/Tabla.htm?t=24455',
          appliedFilters: [`provincia:${territorio.provincia}`],
          period: 'nult=2',
        },
      },
    ];

    const trazasMcp: McpTraceEvent[] = [
      {
        step: 1,
        tool: 'ine_select_operation',
        argsSummary: 'queries=["renta hogares","padron","vivienda","transmision derechos","hipotecas"]',
        durationMs: 12,
        status: 'ok',
        detail: 'Operaciones resueltas: 353 (ADRH), 22 (DPOP), 15 (IPV), 7 (ETDP), 40 (HPT)',
      },
      {
        step: 2,
        tool: 'ine_select_multiple_tables',
        argsSummary: 'operations=[353, 22, 15, 7, 40]',
        durationMs: 18,
        status: 'ok',
        detail: '5 tablas oficiales identificadas en paralelo',
      },
      {
        step: 3,
        tool: 'ine_select_multiple_table_groups',
        argsSummary: 'tables=[30824, 29005, 25171, 6150, 24455]',
        durationMs: 14,
        status: 'ok',
        detail: 'Variables territoriales y de indicador consultadas',
      },
      {
        step: 4,
        tool: 'ine_select_multiple_values',
        argsSummary: `territorio=${territorio.municipio} (${territorio.codigoIne}), ${territorio.provincia}, ${territorio.comunidadAutonoma}`,
        durationMs: 19,
        status: 'ok',
        detail: 'Filtros tv (FK_Variable:Id) validados en sesión MCP',
      },
      {
        step: 5,
        tool: 'ine_select_multiple_table_data',
        argsSummary: 'tables=[30824, 29005, 25171, 6150, 24455], nult=2',
        durationMs: 24,
        status: 'ok',
        sourceUrl: 'https://www.ine.es/jaxiT3/Tabla.htm?t=30824',
        detail: 'Observaciones y metadatos de fuente INEbase devueltos',
      },
    ];

    return {
      territorio,
      generatedAt: new Date().toISOString(),
      dataMode: this.mode,
      status: 'ok',
      resumenEjecutivo: buildExecutiveSummary(territorio, indicadores),
      indicadores,
      trazasMcp,
      aviso:
        'Modo de demostración determinista (INE_DATA_MODE=stub). Configura INE_DATA_MODE=mcp con es-ine/mcp local para consultar la API JSON del INE en tiempo real.',
    };
  }
}
