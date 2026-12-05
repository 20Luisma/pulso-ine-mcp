import { findTerritorioByCode } from '../domain/territorios.js';
import type { FichaZonaInmobiliaria, IneDataClient } from '../domain/types.js';

const CODIGO_INE_REGEX = /^\d{5}$/;

export class DomainValidationError extends Error {
  public readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'DomainValidationError';
  }
}

export class TerritorioNotFoundError extends Error {
  public readonly statusCode = 404;

  constructor(codigoIne: string) {
    super(`Municipio con código INE '${codigoIne}' no encontrado en el catálogo habilitado.`);
    this.name = 'TerritorioNotFoundError';
  }
}

export class GetMunicipioDossier {
  constructor(private readonly client: IneDataClient) {}

  public async execute(codigoIne: string): Promise<FichaZonaInmobiliaria> {
    const normalized = codigoIne.trim();
    if (!CODIGO_INE_REGEX.test(normalized)) {
      throw new DomainValidationError(
        'El parámetro "municipio" debe ser un código INE oficial de exactamente 5 dígitos (ej. 28079).',
      );
    }

    const territorio = findTerritorioByCode(normalized);
    if (!territorio) {
      throw new TerritorioNotFoundError(normalized);
    }

    return this.client.getDossier(territorio);
  }
}
