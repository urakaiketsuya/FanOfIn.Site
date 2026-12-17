import Button from "../../components/ui/Button";
import { useTabParam } from "../../lib/useTabParam";

const reports = {
  cards: {
    usage: "Most played",
    decks: "Decks & builds",
    rankings: "Card rankings",
    art: "Art tags",
    unique: "Unique choices",
    signatures: "Signature picks",
    first: "First appearances",
    trends: "Recent changes",
  },
  matchups: {
    players: "Rivals",
    champions: "Champions",
    upsets: "Upsets",
  },
  comparison: {
    summary: "Summary",
    opponents: "Common opponents",
    regions: "By region",
  },
};

export type CardReport = keyof typeof reports.cards;

export function usePlayerReport<T extends keyof typeof reports>(group: T) {
  type Key = keyof typeof reports[T] & string;
  const options = reports[group];
  const keys = Object.keys(options) as Key[];
  const [view, select] = useTabParam<Key>(group + "-view", keys, keys[0]);
  const layout = group === "cards" ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3";
  const picker = (
    <div role="group" aria-label={group + " reports"} className={`mt-4 grid gap-2 ${layout}`}>
      {keys.map(key => (
        <Button
          key={key}
          size={group === "cards" ? "md" : "sm"}
          variant={view === key ? "primary" : "secondary"}
          aria-pressed={view === key}
          className="leading-tight [overflow-wrap:anywhere] aria-pressed:underline aria-pressed:underline-offset-4"
          onClick={() => select(key)}
        >
          {String(options[key])}
        </Button>
      ))}
    </div>
  );
  return [view, picker] as const;
}
