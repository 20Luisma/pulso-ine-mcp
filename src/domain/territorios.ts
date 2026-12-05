import { MUNICIPIOS_INE_RAW } from './data/municipiosIneData.js';
import { findProvinciaByCodigoMunicipio, PROVINCIAS_INE, type ProvinciaMeta } from './provincias.js';
import type { Territorio } from './types.js';

function buildCatalog(): readonly Territorio[] {
  const result: Territorio[] = [];
  for (const line of MUNICIPIOS_INE_RAW.split('\n')) {
    const sep = line.indexOf('|');
    if (sep <= 0) continue;
    const codigoIne = line.slice(0, sep);
    const municipio = line.slice(sep + 1);
    const prov = findProvinciaByCodigoMunicipio(codigoIne);
    if (!prov) continue;
    result.push({
      codigoIne,
      municipio,
      provincia: prov.provincia,
      comunidadAutonoma: prov.comunidadAutonoma,
    });
  }
  return result;
}

export const CATALOGO_TERRITORIOS: readonly Territorio[] = buildCatalog();

const TERRITORIO_BY_CODE = new Map<string, Territorio>(
  CATALOGO_TERRITORIOS.map((item) => [item.codigoIne, item]),
);

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function listTerritorios(): readonly Territorio[] {
  return CATALOGO_TERRITORIOS;
}

export function findTerritorioByCode(codigoIne: string): Territorio | undefined {
  return TERRITORIO_BY_CODE.get(codigoIne.trim());
}

export function listComunidadesAutonomas(): readonly string[] {
  const unique = new Set(Object.values(PROVINCIAS_INE).map((item) => item.comunidadAutonoma));
  return Array.from(unique).sort((a, b) => a.localeCompare(b, 'es'));
}

export function listProvincias(comunidadAutonoma?: string): readonly ProvinciaMeta[] {
  const all = Object.values(PROVINCIAS_INE);
  const filtered = comunidadAutonoma
    ? all.filter((item) => item.comunidadAutonoma === comunidadAutonoma)
    : all;
  return filtered.sort((a, b) => a.provincia.localeCompare(b.provincia, 'es'));
}

export function listMunicipiosByProvincia(provincia: string): readonly Territorio[] {
  return CATALOGO_TERRITORIOS.filter((item) => item.provincia === provincia);
}

export function searchTerritorios(query: string, limit = 25): readonly Territorio[] {
  const normalized = normalizeText(query);
  if (!normalized) {
    return [];
  }
  const exact: Territorio[] = [];
  const prefix: Territorio[] = [];
  const contains: Territorio[] = [];
  const byProv: Territorio[] = [];

  for (const item of CATALOGO_TERRITORIOS) {
    const mun = normalizeText(item.municipio);
    if (item.codigoIne === normalized || mun === normalized) {
      exact.push(item);
    } else if (item.codigoIne.startsWith(normalized) || mun.startsWith(normalized)) {
      prefix.push(item);
    } else if (mun.includes(normalized)) {
      contains.push(item);
    } else if (normalizeText(item.provincia).includes(normalized)) {
      byProv.push(item);
    }
  }

  return [...exact, ...prefix, ...contains, ...byProv].slice(0, limit);
}
