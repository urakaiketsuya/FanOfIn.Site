import type { Card } from '@gatcg/shared';

/** Alternate branches are distinct. A choice of opening Spirits is ambiguous. */
export function championCohort(champions: Card[]): string | null {
  const spirits = champions.filter(c => c.level === 0);
  const line = champions.filter(c => c.level).map(c => c.name).sort();
  if (spirits.length !== 1 || !line.length) return null;
  return [spirits[0].element, ...line].join('|');
}
