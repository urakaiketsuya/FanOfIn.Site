import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { championNameToSlug, type Card, type GaoChampion, type GaoRecord, type SimulatorSummary } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import { gaoQuantitySuggestion } from "./gaoQuantity";
import { legalMaxCopies } from "../../lib/cardQuantityAdvice";
import Button from "../../components/ui/Button";
import Section from "../../components/ui/Section";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { useChampionCardImages } from "../players/useChampionCardImages";
import { useCardCatalog } from "../cards/useCardCatalog";
import { useSimulatorSummaryData } from "./data";

type Source = NonNullable<SimulatorSummary["matchSources"]>[number];
const percent = (n: number, total: number) => total ? (100 * n / total).toFixed(1) + "%" : "–";
const link = "inline-flex min-h-control items-center gap-2 rounded text-ctp-blue hover:underline focus-visible:outline-2 focus-visible:outline-ctp-blue";
const tabs = [
  { key: "opponents", label: "Opponents" }, { key: "elements", label: "Elements" },
  { key: "cores", label: "Archetype cores" }, { key: "cards", label: "Cards" },
] as const;

function outcome(row: GaoRecord) {
  return <span className="tabular-nums">{percent(row.wins, row.matches)} · {row.wins}W {row.matches - row.wins - row.draws}L {row.draws}D</span>;
}

function CardChoices({ row, catalog }: { row: GaoChampion; catalog: Card[] }) {
  const [suggestions, setSuggestions] = useState(false);
  const [limit, setLimit] = useState(12);
  const [query, setQuery] = useState("");
  const byId = useMemo(() => new Map(catalog.map(card => [card.uuid, card])), [catalog]);
  const cards = row.cards.filter(c => (byId.get(c.cardId)?.name ?? c.cardId).toLowerCase().includes(query.trim().toLowerCase()));
  const advice = new Map<string, ReturnType<typeof gaoQuantitySuggestion>>();
  if (suggestions) {
    for (const entry of cards) {
      const card = byId.get(entry.cardId);
      if (!card) continue;
      const result = gaoQuantitySuggestion(entry, legalMaxCopies(card));
      if (result) advice.set(entry.cardId, result);
    }
  }
  const visible = suggestions ? cards.filter(c => advice.has(c.cardId)) : cards;
  return <>
    <input type="search" aria-label="Search champion cards" placeholder="Search champion cards" value={query}
      className="my-2 min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue"
      onChange={e => { setQuery(e.target.value); setLimit(12); }} />
    <label className="flex min-h-control items-center gap-2">
      <input type="checkbox" checked={suggestions} onChange={event => { setSuggestions(event.target.checked); setLimit(12); }} />
      Only show cards with copy-count suggestions
    </label>
    <ul className="grid gap-2 lg:grid-cols-2">
      {visible.slice(0, limit).map(entry => {
        const card = byId.get(entry.cardId);
        const suggestion = advice.get(entry.cardId);
        return <li key={entry.cardId} className="rounded-lg border border-ctp-surface1 p-3">
          {card ? <Link className={link} to={`/cards/${card.slug}`}>
            <span aria-hidden="true" className="w-12 shrink-0"><CardArtTile card={card} name={card.name} /></span>{card.name}
          </Link> : <span className="break-all">{entry.cardId}</span>}
          <p className="mt-1">{entry.matches} decks · {percent(entry.matches, row.matches)} inclusion</p>
          {outcome(entry)}
          {suggestion && <p className="mt-1 font-medium">Consider {suggestion.quantity}× instead of the usual {suggestion.optimizedFrom}× · {suggestion.sampleSize} matches</p>}
          {entry.quantities.map(q => <p key={q.copies} className="mt-1 text-ctp-subtext1">{q.copies}× · {q.matches} decks · {outcome(q)}</p>)}
        </li>;
      })}
    </ul>
    {!cards.length && <p>{query ? "No matching cards." : "No cards with five matches yet."}</p>}
    {suggestions && !!cards.length && !visible.length && <p>No copy counts meet the evidence threshold.</p>}
    {visible.length > limit && <Button className="mt-2" onClick={() => setLimit(limit + 12)}>Show more cards</Button>}
  </>;
}

function Results({ row, decks, profile }: { row: GaoChampion; decks: number; profile: boolean }) {
  const [tab, setTab] = useState<typeof tabs[number]["key"]>("opponents");
  const catalog = useCardCatalog();
  const art = useChampionCardImages([row.name, ...row.opponents.map(o => o.name)]);
  const identity = (name: string) => <Link className={link} to={`/champions/${championNameToSlug(name)}/stats?tab=matchups`}>
    {art.has(name) && <span aria-hidden="true" className="w-12 shrink-0"><CardArtTile name={name} card={art.get(name)} /></span>}{name}
  </Link>;
  return <div className="mt-3 space-y-3 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-3">
      {profile ? <Link className={link} to={`/simulator?source=gao&champion=${encodeURIComponent(row.name)}`}>Compare GAO champions</Link> : identity(row.name)}
      <div><p>{row.decks} decks · {percent(row.decks, decks)} share</p>
        <p className="font-medium">{row.matches} matches · {outcome(row)}</p></div>
    </div>
    <p className="text-ctp-subtext1">Results exclude {row.mirrors} mirror {row.mirrors === 1 ? "match" : "matches"} · 5-match minimum per breakdown</p>
    <dl className="grid gap-2 sm:grid-cols-3">
      {([["Going first", row.first], ["Going second", row.second]] as const).map(([label, game]) =>
        <div key={label}><dt className="text-ctp-subtext1">{label}</dt><dd>{game.games ? `${percent(game.wins, game.games)} · ${game.wins} wins in ${game.games} games` : "–"}</dd></div>)}
      <div><dt className="text-ctp-subtext1">Average length</dt><dd>{row.gamesWithTurns ? `${(row.turns / row.gamesWithTurns).toFixed(1)} turns · ${row.gamesWithTurns} games` : "–"}</dd></div>
    </dl>
    <Tabs baseId="gao-results" label="GAO champion results" active={tab} onChange={setTab} tabs={[...tabs]} wrap />
    {tabs.map(({ key }) => <TabPanel key={key} baseId="gao-results" active={tab} tab={key}>
      {key === "cards" ? <CardChoices row={row} catalog={catalog} /> : row[key].length ?
        <ul className="divide-y divide-ctp-surface1">{row[key].map(entry =>
          <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={entry.name}>
            {key === "opponents" ? identity(entry.name) : <span>{entry.name}</span>}
            <span>{entry.matches} matches · {outcome(entry)}</span>
          </li>)}</ul> : <p>No results with five matches yet.</p>}
    </TabPanel>)}
  </div>;
}

export function SimulatorChampionProfile({ name }: { name: string }) {
  const summary = useSimulatorSummaryData();
  const source = summary?.matchSources?.find(s => s.sourceId === "gao");
  const row = source?.championAnalysis?.champions.find(c => c.name === name);
  const clarent = summary?.champions.filter(c => c.championName?.split(",")[0].trim() === name);
  return <>
    {source && row && <Section className="my-5" title="GAO registered decks" heading="compact">
      <Results key={name} row={row} decks={source.decks} profile />
    </Section>}
    {!!clarent?.length && <Section className="my-5" title="Clarent game telemetry" heading="compact">
      <ul className="divide-y divide-ctp-surface1 text-sm">{clarent.map(c =>
        <li className="flex flex-wrap items-center justify-between gap-2" key={c.championId}>
          <Link className={link} to={`/simulator?source=clarent&clarentChampion=${encodeURIComponent(c.championId)}`}>{c.championName}</Link>
          <span>{c.wins} wins in {c.games} games</span>
        </li>)}</ul>
    </Section>}
  </>;
}

export function GaoChampions({ source }: { source: Source }) {
  const [params, setParams] = useSearchParams();
  const data = source.championAnalysis;
  if (!data) return null;
  const selected = data.champions.find(row => row.name === params.get("champion")) ?? data.champions[0];
  return <Section className="mt-6" title="GAO champions" heading="compact">
    <p className="my-2 text-sm text-ctp-subtext1">{data.classified} single champion · {data.multiple} multi-champion · {data.unresolved} unresolved</p>
    {!selected ? <p>No champion with five non-mirror matches yet.</p> : <>
      <select aria-label="GAO champion" className="min-h-control w-full max-w-md rounded-lg border border-ctp-surface1 bg-ctp-base px-3 focus-visible:outline-2 focus-visible:outline-ctp-blue"
        value={selected.name} onChange={event => {
          const next = new URLSearchParams(params);
          next.set("champion", event.target.value);
          setParams(next);
        }}>
        {data.champions.map(row => <option key={row.name} value={row.name}>{row.name} · {row.decks} decks · {percent(row.wins, row.matches)} wins</option>)}
      </select>
      <Results key={selected.name} row={selected} decks={source.decks} profile={false} />
    </>}
  </Section>;
}
