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

const TRAILING_ARTICLE_REGEX =
  /^(.+?),\s*(l'|el|la|los|las|els|les|lo|sa|ses|es|as|os|o|a)$/;
const LEADING_ARTICLE_REGEX =
  /^(?:l'|el\s+|la\s+|los\s+|las\s+|els\s+|les\s+|lo\s+|sa\s+|ses\s+|es\s+|as\s+|os\s+|o\s+|a\s+)(.+)$/;

function normalizeText(value: string): string {
  return value
    .replace(/[’‘]/g, "'")
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalizeMunicipio(value: string): string {
  const normalized = normalizeText(value);
  const trailing = TRAILING_ARTICLE_REGEX.exec(normalized);
  if (!trailing) return normalized;
  const base = trailing[1]!.trim();
  const article = trailing[2]!;
  return article === "l'" ? `${article}${base}` : `${article} ${base}`;
}

function stripLeadingArticle(canonical: string): string {
  const match = LEADING_ARTICLE_REGEX.exec(canonical);
  return match ? match[1]!.trim() : canonical;
}

function buildSearchKeys(municipio: string): readonly string[] {
  const raw = normalizeText(municipio);
  const keys = new Set<string>([raw]);
  const canonical = canonicalizeMunicipio(municipio);
  keys.add(canonical);
  keys.add(stripLeadingArticle(canonical));
  if (canonical.includes('/') && !canonical.startsWith('poblacion en municipios desaparecidos')) {
    const parts = canonical.split('/').map((part) => part.trim()).filter(Boolean);
    if (parts.length === 2) {
      keys.add(`${parts[1]}/${parts[0]}`);
      keys.add(parts[0]!);
      keys.add(parts[1]!);
    }
  }
  return Array.from(keys);
}

const SEARCH_INDEX = CATALOGO_TERRITORIOS.map((item) => ({
  item,
  keys: buildSearchKeys(item.municipio),
  prov: normalizeText(item.provincia),
}));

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

function isResidualTerritorio(item: Territorio): boolean {
  return item.codigoIne.endsWith('999');
}

export function searchTerritorios(query: string, limit = 25): readonly Territorio[] {
  const normalized = normalizeText(query);
  if (!normalized) {
    return [];
  }
  const canonical = canonicalizeMunicipio(query);
  const stripped = stripLeadingArticle(canonical);
  const queryVariants = Array.from(new Set([normalized, canonical, stripped]));

  const exact: Territorio[] = [];
  const prefix: Territorio[] = [];
  const contains: Territorio[] = [];
  const byProv: Territorio[] = [];
  const residual: Territorio[] = [];

  for (const entry of SEARCH_INDEX) {
    const { item, keys, prov } = entry;
    if (item.codigoIne === normalized) {
      exact.push(item);
    } else if (isResidualTerritorio(item)) {
      if (
        item.codigoIne.startsWith(normalized) ||
        keys.some((k) => queryVariants.some((q) => k.startsWith(q) || k.includes(q))) ||
        prov.includes(normalized)
      ) {
        residual.push(item);
      }
    } else if (keys.some((k) => queryVariants.includes(k))) {
      exact.push(item);
    } else if (
      item.codigoIne.startsWith(normalized) ||
      keys.some((k) => queryVariants.some((q) => k.startsWith(q)))
    ) {
      prefix.push(item);
    } else if (keys.some((k) => queryVariants.some((q) => k.includes(q)))) {
      contains.push(item);
    } else if (prov.includes(normalized)) {
      byProv.push(item);
    }
  }

  return [...exact, ...prefix, ...contains, ...byProv, ...residual].slice(0, limit);
}
