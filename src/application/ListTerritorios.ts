import { listComunidadesAutonomas, listTerritorios } from '../domain/territorios.js';
import type { Territorio } from '../domain/types.js';

export interface TerritoriosCatalogResponse {
  readonly total: number;
  readonly comunidades: readonly string[];
  readonly territorios: readonly Territorio[];
}

export class ListTerritorios {
  public execute(): TerritoriosCatalogResponse {
    const territorios = listTerritorios();
    return {
      total: territorios.length,
      comunidades: listComunidadesAutonomas(),
      territorios,
    };
  }
}
