import { signedPercent } from "../../lib/signedPercent";
import type { Card, CardImpactEntry, PackageCandidateEvidence } from "@gatcg/shared";
import { Link } from "react-router-dom";
import { InlineState } from "../../components/ui/ContentState";
import type { IntentMatch } from "../../lib/cardIntent";
import CardRelatedRow from "./CardRelatedRow";

import { useState } from "react";
import Button from "../../components/ui/Button";
import CardTabSkeleton from "./CardTabSkeleton";
import type { pairingStats } from "./cardPartners";

interface CardPackage {
  id: string;
  label: string;
  explanation: string;
}

interface Props {
  catalog: Card[];
  packages: CardPackage[];
  feeds: IntentMatch[];
  poweredBy: IntentMatch[];
  experimentalCount: number;
  showExperimental: boolean;
  onShowExperimentalChange: (value: boolean) => void;
  evidenceFor: (name: string) => PackageCandidateEvidence | undefined;
  stats?: ReturnType<typeof pairingStats>;
  lifts: CardImpactEntry[];
  loading: boolean;
  initialSort: string;
}

export default function CardPartnersPanel({ catalog, packages, feeds, poweredBy, experimentalCount,
  showExperimental, onShowExperimentalChange, evidenceFor, stats, lifts, loading, initialSort }: Props) {
  const [sort, setSort] = useState(initialSort);
  const [showStaples, setShowStaples] = useState(false);
  const [limit, setLimit] = useState(12);
  const reasons = new Map<string, Set<string>>();
  for (const [direction, matches] of [["Enables", feeds], ["Enabled by", poweredBy]] as const) {
    for (const { card, via, tier } of matches) {
      const labels = reasons.get(card.name) ?? new Set<string>();
      const reason = /^(uses|provides) /.test(via) ? via[0].toUpperCase() + via.slice(1) : `${direction} · ${via}`;
      labels.add(`${reason}${tier === "experimental" ? " (experimental)" : ""}`);
      reasons.set(card.name, labels);
    }
  }
  const byName = new Map(catalog.map(card => [card.name, card]));
  const byLift = new Map(lifts.map(entry => [entry.cardName, entry]));
  const names = new Set([...reasons.keys(), ...(stats?.pairs.keys() ?? [])]);
  const rows = Array.from(names).flatMap(name => {
    const card = byName.get(name);
    const pair = stats?.pairs.get(name);
    const count = pair?.count ?? 0;
    const labels = reasons.get(name);
    const impact = byLift.get(name);
    if (!showStaples && !labels && (pair?.staple || card?.types.includes("CHAMPION"))) return [];
    if ((sort === "lift" && !impact) || (sort === "played" && !count) || (sort === "intent" && !labels)) return [];
    const rank = labels && count ? 3 : impact ? 2 : count ? 1 : 0;
    if (sort === "recommended" && !labels && !impact && count < 5) return [];
    return [{ name, card, count, labels, impact, rank }];
  }).sort((a, b) =>
    (sort === "recommended" ? b.rank - a.rank : 0) ||
    (sort === "lift" ? (b.impact?.adjustedLift ?? 0) - (a.impact?.adjustedLift ?? 0) : 0) ||
    b.count - a.count || a.name.localeCompare(b.name));
  const visible = sort === "lift" ? rows.slice(0, 15) : rows;
  return <div className="mt-3">
    <div className="flex flex-wrap items-center gap-x-4">
      <select aria-label="Partner ranking" className="min-h-control rounded-lg border border-ctp-surface1 bg-ctp-mantle px-3 text-sm" value={sort}
        onChange={e => { setSort(e.target.value); setLimit(12); }}>
        <option value="recommended">Recommended</option>
        <option value="played">Most played</option>
        <option value="lift">Win-rate lift</option>
        <option value="intent">Interactions</option>
      </select>
      <label className="flex min-h-control items-center gap-2 text-sm"><input type="checkbox" checked={showStaples} onChange={e => setShowStaples(e.target.checked)} />Show staples</label>
      {experimentalCount > 0 && <label className="flex min-h-control items-center gap-2 text-sm"><input type="checkbox" checked={showExperimental} onChange={e => onShowExperimentalChange(e.target.checked)} />Experimental interactions</label>}
    </div>
    {packages.length > 0 && <div className="mt-3 rounded-lg border border-ctp-teal/40 bg-ctp-teal/10 p-3"><p className="text-xs font-semibold uppercase tracking-wide text-ctp-teal">Explicit construction package{packages.length === 1 ? "" : "s"}</p><ul className="mt-1.5 space-y-1 text-sm text-ctp-subtext1">{packages.map((deckPackage) => <li key={deckPackage.id}><Link to={`/cards/packages#${deckPackage.id}`} className="font-medium text-ctp-text hover:text-ctp-blue">{deckPackage.label}</Link><span className="text-ctp-subtext0"> – {deckPackage.explanation}</span></li>)}</ul></div>}
    {loading && !!rows.length && <p role="status" className="mt-2 text-xs">Loading deck results…</p>}
    {loading && !rows.length ? <CardTabSkeleton label="Loading partners" /> : !rows.length ?
      <InlineState className="mt-4 text-sm">No matching partners found.</InlineState> :
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">{visible.slice(0, limit).map(({ name, card, count, labels, impact }) => {
        const evidence = labels && evidenceFor(name);
        const summary = <>
          {labels && <div className="text-ctp-teal">{[...labels].join(" · ")}</div>}
          {!!count && stats && <span>{count.toLocaleString()} decks · {(100 * count / stats.total).toFixed(1)}% together</span>}
          {impact && <span className="text-ctp-green"> · {signedPercent(100 * impact.adjustedLift)} lift</span>}
        </>;
        const build = evidence?.archetypeSources?.[0]?.buildName;
        const detail = (impact || evidence) && <>
          {impact && <p>Champion-adjusted win rate with {(100 * impact.avgWinRateWith).toFixed(1)}% ({impact.deckCountWith} decks) · without {(100 * impact.avgWinRateWithout).toFixed(1)}% ({impact.deckCountWithout} decks). Lift includes sample adjustment.</p>}
          {evidence && <p>Package seen in {evidence.matchingDecks} decks{build && ` · ${build}`}</p>}
        </>;
        return card ? <CardRelatedRow key={name} card={card} summary={summary} detail={detail} /> : <li key={name}>{name} {summary}</li>;
      })}</ul>}
    {visible.length > limit && <Button className="mt-3 w-full" onClick={() => setLimit(limit + 12)}>Show more ({visible.length - limit})</Button>}
  </div>;
}
