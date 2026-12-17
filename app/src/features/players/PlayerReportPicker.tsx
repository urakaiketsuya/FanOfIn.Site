import { useTabParam } from "../../lib/useTabParam";

const reports = {
  cards: {
    usage: "Most played cards",
    art: "Art tags",
    unique: "Unique choices",
    first: "First appearances",
    trends: "Recent changes",
    signatures: "Signature choices",
    decks: "Recent decks & builds",
    rankings: "Card rankings",
  },
  matchups: {
    players: "Rivals",
    champions: "Against champions",
    upsets: "Notable upsets",
  },
  comparison: {
    summary: "Summary",
    opponents: "Common opponents",
    regions: "By opponent region",
  },
};

export type CardReport = keyof typeof reports.cards;

export function usePlayerReport<T extends keyof typeof reports>(group: T) {
  type Key = keyof typeof reports[T] & string;
  const options = reports[group];
  const keys = Object.keys(options) as Key[];
  const [view, select] = useTabParam<Key>(group + "-view", keys, keys[0]);
  const picker = <label className="mt-4 flex min-w-0 items-center gap-3 text-sm font-medium">
    Report
    <select aria-label={group + " report"} className="min-h-control min-w-0 flex-1 rounded-lg border border-ctp-surface1 bg-ctp-mantle px-3 text-ctp-text focus-visible:outline-2 focus-visible:outline-ctp-blue sm:max-w-xs"
      value={view} onChange={event => select(event.target.value as Key)}>
      {keys.map(key => <option key={key} value={key}>{String(options[key])}</option>)}
    </select>
  </label>;
  return [view, picker] as const;
}
