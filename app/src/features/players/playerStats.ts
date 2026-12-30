import { recordPercent, type RecordCount } from '@gatcg/shared';

// Published rivals also carry an Elo-style score with half credit for ties.
export function matchWinRate(record: RecordCount): string {
  const rate = recordPercent(record);
  return rate === null ? '—' : `${rate.toFixed(1)}%`;
}

export function matchRecord({ wins, losses, ties }: RecordCount): string {
  return `${wins}–${losses}–${ties}`;
}
