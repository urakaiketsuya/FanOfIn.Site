import { Link } from "react-router-dom";
import type { ArchetypeSummary, Card, ChampionTrend } from "@gatcg/shared";
import { championNameToSlug } from "../../lib/championSlug";
import CardArtTile from "../../components/CardArtTile";

const TREND_LABELS = { rising: "Gaining ground", falling: "Losing ground", stable: "Holding steady", new: "New this season", absent: "Not seen this season", "insufficient-data": "Not enough results yet" };
const TREND_ICONS = { rising: "↗", falling: "↘", stable: "→", new: "+", absent: "—", "insufficient-data": "—" };

export default function ChampionDirectoryCard({ summary, card, trend, showTrend = false, showStats, imagePath, artName }: {
  summary: Pick<ArchetypeSummary, "signature" | "deckCount" | "avgWinRate">; card: Card | undefined; trend?: ChampionTrend;
  showTrend?: boolean; showStats: boolean; imagePath?: string; artName?: string;
}) {
  return <article className="min-w-0" data-component="ChampionGalleryCard">
    <Link to={`/champions/${championNameToSlug(summary.signature)}`}
      className="card-art-action group grid h-full grid-cols-[min(6rem,35%)_minmax(0,1fr)] items-center overflow-hidden rounded-2xl border border-ctp-surface1 bg-ctp-mantle hover:border-ctp-blue/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">
      <div className="p-2"><CardArtTile card={card} name={artName ?? card?.name ?? summary.signature} imagePath={imagePath} /></div>
      <div className="min-w-0 p-3">
        <h2 className="break-words text-lg font-semibold leading-snug text-ctp-text group-hover:text-ctp-blue">{summary.signature}</h2>
        {showTrend && <p className="mt-2 flex items-center gap-2 text-sm text-ctp-subtext1">
          <span aria-hidden="true" className={`text-xl ${trend?.trend === "rising" ? "text-ctp-green" : trend?.trend === "falling" ? "text-ctp-peach" : "text-ctp-subtext1"}`}>{trend ? TREND_ICONS[trend.trend] : "—"}</span>
          {trend ? TREND_LABELS[trend.trend] : "Season trend unavailable"}
        </p>}
        {showStats && <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-ctp-surface1 pt-3 text-sm text-ctp-subtext1">
          <span className="tabular-nums">{summary.deckCount.toLocaleString()} recorded decks</span>
          <span className="tabular-nums">{(summary.avgWinRate * 100).toFixed(0)}% avg. win rate</span>
        </div>}
      </div>
    </Link>
  </article>;
}
