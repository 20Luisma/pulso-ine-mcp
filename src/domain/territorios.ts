import type { Territorio } from './types.js';

export const CATALOGO_TERRITORIOS: readonly Territorio[] = [
  {
    codigoIne: '28079',
    municipio: 'Madrid',
    provincia: 'Madrid',
    comunidadAutonoma: 'Comunidad de Madrid',
  },
  {
    codigoIne: '28115',
    municipio: 'Pozuelo de Alarcón',
    provincia: 'Madrid',
    comunidadAutonoma: 'Comunidad de Madrid',
  },
  {
    codigoIne: '08019',
    municipio: 'Barcelona',
    provincia: 'Barcelona',
    comunidadAutonoma: 'Cataluña',
  },
  {
    codigoIne: '08205',
    municipio: 'Sant Cugat del Vallès',
    provincia: 'Barcelona',
    comunidadAutonoma: 'Cataluña',
  },
  {
    codigoIne: '46250',
    municipio: 'València',
    provincia: 'Valencia/València',
    comunidadAutonoma: 'Comunitat Valenciana',
  },
  {
    codigoIne: '03014',
    municipio: 'Alacant/Alicante',
    provincia: 'Alicante/Alacant',
    comunidadAutonoma: 'Comunitat Valenciana',
  },
  {
    codigoIne: '29067',
    municipio: 'Málaga',
    provincia: 'Málaga',
    comunidadAutonoma: 'Andalucía',
  },
  {
    codigoIne: '29069',
    municipio: 'Marbella',
    provincia: 'Málaga',
    comunidadAutonoma: 'Andalucía',
  },
  {
    codigoIne: '41091',
    municipio: 'Sevilla',
    provincia: 'Sevilla',
    comunidadAutonoma: 'Andalucía',
  },
  {
    codigoIne: '48020',
    municipio: 'Bilbao',
    provincia: 'Bizkaia',
    comunidadAutonoma: 'País Vasco',
  },
  {
    codigoIne: '20069',
    municipio: 'Donostia/San Sebastián',
    provincia: 'Gipuzkoa',
    comunidadAutonoma: 'País Vasco',
  },
  {
    codigoIne: '50297',
    municipio: 'Zaragoza',
    provincia: 'Zaragoza',
    comunidadAutonoma: 'Aragón',
  },
  {
    codigoIne: '07040',
    municipio: 'Palma',
    provincia: 'Illes Balears',
    comunidadAutonoma: 'Illes Balears',
  },
  {
    codigoIne: '30030',
    municipio: 'Murcia',
    provincia: 'Murcia',
    comunidadAutonoma: 'Región de Murcia',
  },
  {
    codigoIne: '35016',
    municipio: 'Las Palmas de Gran Canaria',
    provincia: 'Las Palmas',
    comunidadAutonoma: 'Canarias',
  },
  {
    codigoIne: '15030',
    municipio: 'Coruña, A',
    provincia: 'Coruña, A',
    comunidadAutonoma: 'Galicia',
  },
] as const;

export function listTerritorios(): readonly Territorio[] {
  return CATALOGO_TERRITORIOS;
}

export function findTerritorioByCode(codigoIne: string): Territorio | undefined {
  const normalized = codigoIne.trim();
  return CATALOGO_TERRITORIOS.find((item) => item.codigoIne === normalized);
}

export function listComunidadesAutonomas(): readonly string[] {
  const unique = new Set(CATALOGO_TERRITORIOS.map((item) => item.comunidadAutonoma));
  return Array.from(unique).sort((a, b) => a.localeCompare(b, 'es'));
}
