import type { IndicadorOficial, Territorio } from './types.js';

export function computeVariationPct(current: number, previous: number): number | undefined {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) {
    return undefined;
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  return Math.round(pct * 10) / 10;
}

export function formatSpanishNumber(value: number, decimals = 0): string {
  return new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function buildExecutiveSummary(
  territorio: Territorio,
  indicadores: readonly IndicadorOficial[],
): string {
  const renta = indicadores.find((item) => item.id === 'adrh-renta-persona');
  const rentaHogar = indicadores.find((item) => item.id === 'adrh-renta-hogar');
  const poblacion = indicadores.find((item) => item.id === 'dpop-poblacion');
  const ipv = indicadores.find((item) => item.id === 'ipv-general');

  const partes: string[] = [
    `Ficha oficial de ${territorio.municipio} (${territorio.provincia}, ${territorio.comunidadAutonoma}).`,
  ];

  if (renta?.valor !== null && renta !== undefined) {
    partes.push(`Renta neta media por persona de ${renta.valorFormateado} (${renta.periodo}).`);
  }
  if (rentaHogar?.valor !== null && rentaHogar !== undefined && rentaHogar.valor > 0) {
    const cuota30 = Math.round((rentaHogar.valor * 0.3) / 12);
    partes.push(
      `Cuota hipotecaria orientativa saludable (30 % de la renta neta del hogar): ${formatSpanishNumber(cuota30)} €/mes.`,
    );
  }
  if (poblacion?.valor !== null && poblacion !== undefined) {
    partes.push(`Población oficial empadronada de ${poblacion.valorFormateado} (${poblacion.periodo}).`);
  }
  if (ipv?.variacionAnualPct !== undefined) {
    const signo = ipv.variacionAnualPct >= 0 ? '+' : '';
    partes.push(
      `Variación interanual del IPV autonómico del ${signo}${formatSpanishNumber(ipv.variacionAnualPct, 1)} %.`,
    );
  }

  return partes.join(' ');
}
