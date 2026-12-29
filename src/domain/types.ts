export type AmbitoIndicador = 'municipio' | 'provincia' | 'ccaa';

export type DataMode = 'mcp' | 'stub';

export interface Territorio {
  readonly codigoIne: string;
  readonly municipio: string;
  readonly provincia: string;
  readonly comunidadAutonoma: string;
}

export interface IneSourceReference {
  readonly operationId: string;
  readonly operationCode: string;
  readonly operationName: string;
  readonly tableId: string;
  readonly tableName: string;
  readonly url: string;
  readonly appliedFilters: readonly string[];
  readonly period: string;
}

export interface IndicadorOficial {
  readonly id: string;
  readonly ambito: AmbitoIndicador;
  readonly titulo: string;
  readonly valor: number | null;
  readonly valorFormateado: string;
  readonly unidad: string;
  readonly variacionAnualPct?: number;
  readonly periodo: string;
  readonly fuente: IneSourceReference;
}

export interface McpTraceEvent {
  readonly step: number;
  readonly tool: string;
  readonly argsSummary: string;
  readonly durationMs: number;
  readonly status: 'ok' | 'cached' | 'error';
  readonly sourceUrl?: string;
  readonly detail?: string;
}

export interface FichaZonaInmobiliaria {
  readonly territorio: Territorio;
  readonly generatedAt: string;
  readonly dataMode: DataMode;
  readonly status: 'ok' | 'degraded';
  readonly resumenEjecutivo: string;
  readonly indicadores: readonly IndicadorOficial[];
  readonly trazasMcp: readonly McpTraceEvent[];
  readonly aviso?: string;
}

export interface HealthStatus {
  readonly ok: boolean;
  readonly mode: DataMode;
  readonly detail: string;
}

export interface IneDataClient {
  readonly mode: DataMode;
  getDossier(territorio: Territorio): Promise<FichaZonaInmobiliaria>;
  healthCheck(): Promise<HealthStatus>;
  warmup?(): Promise<void>;
}
