import { describe, expect, it } from 'vitest';
import {
  DomainValidationError,
  GetMunicipioDossier,
  TerritorioNotFoundError,
} from '../../src/application/GetMunicipioDossier.js';
import { ListTerritorios } from '../../src/application/ListTerritorios.js';
import { ErrorLogger } from '../../src/infrastructure/ErrorLogger.js';
import { StubIneDataClient } from '../../src/infrastructure/StubIneDataClient.js';

describe('Application: casos de uso y observabilidad', () => {
  it('obtiene una ficha completa con fuentes verificables de INEbase', async () => {
    const client = new StubIneDataClient();
    const useCase = new GetMunicipioDossier(client);

    const dossier = await useCase.execute('28079');
    expect(dossier.territorio.municipio).toBe('Madrid');
    expect(dossier.indicadores.length).toBe(7);
    expect(dossier.trazasMcp.length).toBe(5);
    for (const ind of dossier.indicadores) {
      expect(ind.fuente.url).toMatch(/^https:\/\/www\.ine\.es\//);
    }
  });

  it('usa métricas por defecto para municipios sin override en stub', async () => {
    const useCase = new GetMunicipioDossier(new StubIneDataClient());
    const dossier = await useCase.execute('30030');
    expect(dossier.territorio.municipio).toBe('Murcia');
    expect(dossier.indicadores.length).toBe(7);
  });

  it('rechaza códigos INE inválidos con error 400 y desconocidos con 404', async () => {
    const useCase = new GetMunicipioDossier(new StubIneDataClient());

    await expect(useCase.execute('abc')).rejects.toBeInstanceOf(DomainValidationError);
    await expect(useCase.execute('99999')).rejects.toBeInstanceOf(TerritorioNotFoundError);
  });

  it('lista el catálogo completo y soporta filtros por provincia y búsqueda', () => {
    const useCase = new ListTerritorios();
    const base = useCase.execute();
    expect(base.total).toBeGreaterThan(8000);
    expect(base.comunidades.length).toBe(19);
    expect(base.provincias.length).toBe(52);

    const byProv = useCase.execute({ provincia: 'Barcelona' });
    expect(byProv.territorios.length).toBeGreaterThan(300);

    const byQuery = useCase.execute({ q: 'Sant Cugat' });
    expect(byQuery.territorios.some((item) => item.codigoIne === '08205')).toBe(true);
  });

  it('emite logs JSON estructurados fail-safe sin romper ante fallos del sink', () => {
    const lines: string[] = [];
    const logger = new ErrorLogger((line) => lines.push(line));
    logger.info('Inicio', { port: 4180 });
    logger.warn('Aviso');
    logger.error('Fallo controlado', new Error('boom'), { step: 1 });
    logger.error('Fallo texto', 'detalle-plano');

    expect(lines.length).toBe(4);
    expect(JSON.parse(lines[0] ?? '{}').level).toBe('info');
    expect(JSON.parse(lines[2] ?? '{}').context.errorMessage).toBe('boom');
    expect(logger.isSentryConfigured()).toBe(false);

    const brokenLogger = new ErrorLogger(() => {
      throw new Error('sink roto');
    });
    expect(() => brokenLogger.error('No debe lanzar')).not.toThrow();
  });
});
