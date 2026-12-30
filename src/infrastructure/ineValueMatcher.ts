export interface IneRawValue {
  readonly Id?: number | string;
  readonly FK_Variable?: number | string;
  readonly Codigo?: string | number;
  readonly Nombre?: string;
}

export function normalizeIneName(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function selectBestValue(
  values: readonly IneRawValue[],
  targetName: string,
  preferredFkVariable?: number,
  targetCode?: string,
): IneRawValue | undefined {
  const candidates =
    preferredFkVariable !== undefined
      ? values.filter((v) => Number(v.FK_Variable) === preferredFkVariable)
      : [...values];
  const pool =
    candidates.length > 0 ? candidates : preferredFkVariable === 19 ? [] : values;
  if (pool.length === 0) return undefined;

  if (targetCode !== undefined && targetCode.trim().length > 0) {
    const code = targetCode.trim();
    const byCode = pool.find((v) => String(v.Codigo ?? '').trim() === code);
    if (byCode) return byCode;
  }

  const target = normalizeIneName(targetName);
  const exact = pool.find((v) => normalizeIneName(v.Nombre ?? '') === target);
  if (exact) return exact;

  const targetParts = target.split('/').map((part) => part.trim()).filter(Boolean);
  const byAlias = pool.find((v) => {
    const norm = normalizeIneName(v.Nombre ?? '');
    if (preferredFkVariable === 19) {
      const normParts = norm.split('/').map((part) => part.trim()).filter(Boolean);
      return targetParts.some((part) => norm === part || normParts.includes(part));
    }
    return targetParts.some((part) => norm === part || norm.includes(part));
  });
  return byAlias ?? (preferredFkVariable === 19 ? undefined : pool[0]);
}

export function toTvFilter(val: IneRawValue | undefined): string | undefined {
  if (!val || val.FK_Variable === undefined || val.Id === undefined) {
    return undefined;
  }
  return `${String(val.FK_Variable)}:${String(val.Id)}`;
}
