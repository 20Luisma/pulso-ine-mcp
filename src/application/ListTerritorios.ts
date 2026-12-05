import type { ProvinciaMeta } from '../domain/provincias.js';
import {
  listComunidadesAutonomas,
  listMunicipiosByProvincia,
  listProvincias,
  listTerritorios,
  searchTerritorios,
} from '../domain/territorios.js';
import type { Territorio } from '../domain/types.js';

export interface TerritoriosQuery {
  readonly provincia?: string;
  readonly q?: string;
}

export interface TerritoriosCatalogResponse {
  readonly total: number;
  readonly comunidades: readonly string[];
  readonly provincias: readonly ProvinciaMeta[];
  readonly territorios: readonly Territorio[];
}

export class ListTerritorios {
  public execute(query: TerritoriosQuery = {}): TerritoriosCatalogResponse {
    const total = listTerritorios().length;
    const comunidades = listComunidadesAutonomas();
    const provincias = listProvincias();

    if (query.q && query.q.trim().length > 0) {
      return {
        total,
        comunidades,
        provincias,
        territorios: searchTerritorios(query.q, 30),
      };
    }

    if (query.provincia && query.provincia.trim().length > 0) {
      return {
        total,
        comunidades,
        provincias,
        territorios: listMunicipiosByProvincia(query.provincia.trim()),
      };
    }

    return {
      total,
      comunidades,
      provincias,
      territorios: listMunicipiosByProvincia('Madrid'),
    };
  }
}
