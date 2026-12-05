import { describe, expect, it } from 'vitest';
import { buildExecutiveSummary, computeVariationPct, formatSpanishNumber } from '../../src/domain/metrics.js';
import {
  findTerritorioByCode,
  listComunidadesAutonomas,
  listTerritorios,
} from '../../src/domain/territorios.js';
import { StubIneDataClient } from '../../src/infrastructure/StubIneDataClient.js';

describe('Domain: territorios y métricas', () => {
  it('lista territorios y comunidades autónomas ordenadas', () => {
    const territorios = listTerritorios();
    const comunidades = listComunidadesAutonomas();

    expect(territorios.length).toBeGreaterThanOrEqual(10);
    expect(comunidades).toContain('Comunidad de Madrid');
    expect(comunidades).toContain('Cataluña');
    expect(findTerritorioByCode('28079')?.municipio).toBe('Madrid');
    expect(findTerritorioByCode('99999')).toBeUndefined();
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

    const negSummary = buildExecutiveSummary(madrid, [
      {
        ...dossier.indicadores[3]!,
        variacionAnualPct: -2.4,
      },
    ]);
    expect(negSummary).toContain('-2,4 %');
  });
});
