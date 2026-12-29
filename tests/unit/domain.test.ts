import { describe, expect, it } from 'vitest';
import { buildExecutiveSummary, computeVariationPct, formatSpanishNumber } from '../../src/domain/metrics.js';
import {
  findTerritorioByCode,
  listComunidadesAutonomas,
  listMunicipiosByProvincia,
  listProvincias,
  listTerritorios,
  searchTerritorios,
} from '../../src/domain/territorios.js';
import { StubIneDataClient } from '../../src/infrastructure/StubIneDataClient.js';

describe('Domain: territorios y métricas', () => {
  it('lista los 8.192 municipios oficiales, 52 provincias y 19 comunidades', () => {
    const territorios = listTerritorios();
    const comunidades = listComunidadesAutonomas();
    const provincias = listProvincias();

    expect(territorios.length).toBeGreaterThan(8000);
    expect(provincias.length).toBe(52);
    expect(comunidades.length).toBe(19);
    expect(comunidades).toContain('Comunidad de Madrid');
    expect(comunidades).toContain('Cataluña');
    expect(findTerritorioByCode('28079')?.municipio).toBe('Madrid');
    expect(findTerritorioByCode('08205')?.municipio).toBe('Sant Cugat del Vallès');
    expect(findTerritorioByCode('99999')).toBeUndefined();

    const barcelonaMuns = listMunicipiosByProvincia('Barcelona');
    expect(barcelonaMuns.length).toBeGreaterThan(300);

    const search = searchTerritorios('sant cugat');
    expect(search.some((item) => item.codigoIne === '08205')).toBe(true);
    expect(searchTerritorios("L'Hospitalet de Llobregat")[0]?.codigoIne).toBe('08101');
    expect(searchTerritorios("Hospitalet de Llobregat, L'")[0]?.codigoIne).toBe('08101');
    expect(searchTerritorios('A Coruña')[0]?.codigoIne).toBe('15030');
    expect(searchTerritorios('Las Palmas de Gran Canaria')[0]?.codigoIne).toBe('35016');
    expect(searchTerritorios('Alicante/Alacant')[0]?.codigoIne).toBe('03014');
    expect(searchTerritorios('València')[0]?.codigoIne).toBe('46250');
    expect(searchTerritorios('Valencia')[0]?.codigoIne).toBe('46250');
    expect(searchTerritorios('Sevilla', 5).some((item) => item.codigoIne === '41999')).toBe(false);
    expect(searchTerritorios('46999')[0]?.codigoIne).toBe('46999');
    expect(searchTerritorios('')).toEqual([]);
  });

  it('calcula variaciones porcentuales y maneja casos borde', () => {
    expect(computeVariationPct(110, 100)).toBe(10);
    expect(computeVariationPct(95, 100)).toBe(-5);
    expect(computeVariationPct(100, 0)).toBeUndefined();
    expect(computeVariationPct(Number.NaN, 100)).toBeUndefined();
  });

  it('formatea números en formato español y genera resumen ejecutivo', async () => {
    expect(formatSpanishNumber(12345.6, 1)).toContain('12');
    const stub = new StubIneDataClient();
    const madrid = findTerritorioByCode('28079');
    expect(madrid).toBeDefined();
    if (!madrid) return;

    const dossier = await stub.getDossier(madrid);
    const summary = buildExecutiveSummary(madrid, dossier.indicadores);
    expect(summary).toContain('Madrid');
    expect(summary).toContain('Renta neta media por persona');
    expect(summary).toContain('IPV');

    const emptySummary = buildExecutiveSummary(madrid, []);
    expect(emptySummary).toBe('Ficha oficial de Madrid (Madrid, Comunidad de Madrid).');

    const ipv = dossier.indicadores.find((item) => item.id === 'ipv-general');
    expect(ipv).toBeDefined();
    if (!ipv) return;
    const negSummary = buildExecutiveSummary(madrid, [
      {
        ...ipv,
        variacionAnualPct: -2.4,
      },
    ]);
    expect(negSummary).toContain('-2,4 %');
  });
});
