import MetricGrid from "../../components/ui/MetricGrid";
import { formatPercent } from "../../lib/format";
import DisclosureChevron from "../../components/DisclosureChevron";
import Button from "../../components/ui/Button";
import CardRarityControls from "../../components/filters/CardRarityControls";
import { DEFAULT_RARITY_CONTROLS } from "../cards/rarities";
import CardQueryInput from "../../components/CardQueryInput";
import { searchCardPool } from "../cards/filters";
import { cardImagePath } from "../../lib/previewCards";
import { useMemo, useState } from "react";
import type { Card } from "@gatcg/shared";
import CardImage from "../../components/CardImage";
import { computeInteractionCoverage, type InteractionCoverageResult } from "../../lib/interactionCoverage";
import { inferStartingHandSize, type PlayOrder } from "../../lib/turnToPlay";

interface Line { name: string; quantity: number }
interface Scenario { id: string; name: string; turn: number; answers: string[] }

export default function InteractionCoverageMatrix({ mainLines, materialLines, sideboardLines, catalogByName, initialMatchup = "" }: { mainLines: Line[]; materialLines: Line[]; sideboardLines: Line[]; catalogByName: Map<string, Card>; initialMatchup?: string }) {
  const [scenarios, setScenarios] = useState<Scenario[]>([{ id: "1", name: initialMatchup, turn: 3, answers: [] }]);
  const [activeId, setActiveId] = useState("1");
  const [playOrder, setPlayOrder] = useState<PlayOrder>("first");
  const [query, setQuery] = useState("");
  const [rarityControls, setRarityControls] = useState(DEFAULT_RARITY_CONTROLS);
  const active = scenarios.find((scenario) => scenario.id === activeId) ?? scenarios[0];
  const deckSize = mainLines.reduce((sum, line) => sum + line.quantity, 0);
  const opening = inferStartingHandSize(materialLines, catalogByName);
  const allLines = useMemo(() => {
    const names = new Set([...mainLines, ...sideboardLines].map((line) => line.name));
    return searchCardPool([...names].map(name => ({ name })), catalogByName, query, rarityControls).map(({ name }) => ({ name, main: mainLines.find((line) => line.name === name)?.quantity ?? 0, side: sideboardLines.find((line) => line.name === name)?.quantity ?? 0 }));
  }, [mainLines, sideboardLines, catalogByName, query, rarityControls]);
  const rows = scenarios.map((scenario) => {
    const mainCopies = mainLines.filter((line) => scenario.answers.includes(line.name)).reduce((sum, line) => sum + line.quantity, 0);
    const sideCopies = sideboardLines.filter((line) => scenario.answers.includes(line.name)).reduce((sum, line) => sum + line.quantity, 0);
    return { scenario, ready: scenario.name.trim().length > 0 && scenario.answers.length > 0, result: computeInteractionCoverage(deckSize, opening, scenario.turn, playOrder, mainCopies, sideCopies) };
  });
  const activeRow = rows.find(row => row.scenario === active);
  const readyRows = rows.filter(row => row.ready);

  function removeActive() {
    const remaining = scenarios.filter(scenario => scenario !== active);
    if (!remaining.length) return;
    setScenarios(remaining);
    setActiveId(remaining[0].id);
  }

  function update(id: string, change: Partial<Scenario>) { setScenarios((current) => current.map((scenario) => scenario.id === id ? { ...scenario, ...change } : scenario)); }
  function toggle(name: string) { if (!active) return; update(active.id, { answers: active.answers.includes(name) ? active.answers.filter((answer) => answer !== name) : [...active.answers, name] }); }
  function addScenario() { const id = crypto.randomUUID(); setScenarios((current) => [...current, { id, name: `Scenario ${current.length + 1}`, turn: 3, answers: [] }]); setActiveId(id); }

  return <section data-component="InteractionCoverageMatrix" className="pt-3">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold text-ctp-text">Matchup Answer Access</h3><p className="mt-1 max-w-2xl text-xs text-ctp-subtext0">Start with a specific opposing deck or plan, choose the cards that answer it, and set the turn when an answer must be available.</p></div><label className="text-xs text-ctp-subtext0">Play order<select value={playOrder} onChange={(event) => setPlayOrder(event.target.value as PlayOrder)} className="ml-2 min-h-control rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-ctp-text"><option value="first">Going first</option><option value="second">Going second</option></select></label></div>
    <p className="mt-3 rounded-lg border border-ctp-blue/30 bg-ctp-blue/5 p-3 text-xs leading-5 text-ctp-subtext1">This tool needs matchup knowledge. It measures whether you draw the answers you select; it cannot decide whether a card is actually effective against the named opponent.</p>
    <div className="mt-4 flex flex-wrap gap-2 pb-1">{scenarios.map((scenario, index) => <Button key={scenario.id} size="sm" aria-pressed={scenario.id === activeId} variant={scenario.id === activeId ? "primary" : "secondary"} onClick={() => setActiveId(scenario.id)} className="max-w-full break-words">
      {scenario.id === activeId && <span aria-hidden="true">✓ </span>}{scenario.name.trim() || `Matchup ${index + 1}`}
    </Button>)}{scenarios.length < 4 && <Button size="sm" onClick={addScenario}>+ Matchup</Button>}</div>
    {active && <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]"><div><div className="grid gap-2 sm:grid-cols-[1fr_8rem]"><label className="text-xs text-ctp-subtext0">Opposing deck or plan<input value={active.name} onChange={(event) => update(active.id, { name: event.target.value })} placeholder="e.g. Lorraine weapons" className="mt-1 min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-sm text-ctp-text" /></label><label className="text-xs text-ctp-subtext0">Answer needed by<select value={active.turn} onChange={(event) => update(active.id, { turn: Number(event.target.value) })} className="mt-1 block min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-sm text-ctp-text">{[1,2,3,4,5,6,7,8].map((turn) => <option key={turn} value={turn}>Turn {turn}</option>)}</select></label></div><CardQueryInput value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter possible answers…" aria-label="Filter possible answers" className="mt-3 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-sm text-ctp-text" /><CardRarityControls value={rarityControls} onChange={setRarityControls} /><div className="mt-2 max-h-80 space-y-2 overflow-y-auto">{allLines.map((line) => { const card = catalogByName.get(line.name); return <label key={line.name} className={`grid min-h-16 cursor-pointer grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border p-2 ${active.answers.includes(line.name) ? "border-ctp-blue/60 bg-ctp-blue/10" : "border-ctp-surface1 bg-ctp-mantle"}`}>{card && cardImagePath(card) ? <CardImage image={cardImagePath(card)} alt="" className="h-12 w-9 rounded object-cover object-top" /> : <span className="h-12 w-9 rounded bg-ctp-surface0" />}<span className="min-w-0"><span className="block truncate text-sm text-ctp-text">{line.name}</span><span className="text-[10px] text-ctp-subtext0">{line.main} main{line.side > 0 ? ` · ${line.side} side` : ""}</span></span><input type="checkbox" checked={active.answers.includes(line.name)} onChange={() => toggle(line.name)} className="h-5 w-5" /></label>; })}</div></div>
      <div className="space-y-3">
        {activeRow?.ready ? <AnswerMetrics result={activeRow.result} /> : (
          <p className="rounded-xl border border-dashed border-ctp-surface1 p-4 text-sm text-ctp-subtext1">
            Name the opposing deck or plan and select at least one answer to calculate access.
          </p>
        )}
        {scenarios.length > 1 && <Button variant="danger" size="sm" onClick={removeActive}>Remove matchup</Button>}
      </div>
    </div>}
    {readyRows.length > 1 && (
      <details className="mt-4 rounded-xl border border-ctp-surface1">
        <summary className="flex min-h-control cursor-pointer list-none items-center justify-between px-3 text-sm font-medium text-ctp-text">
          Compare configured matchups<DisclosureChevron />
        </summary>
        <div className="space-y-2 border-t border-ctp-surface1 p-3">
          {readyRows.map(({ scenario, result }) => (
            <div key={scenario.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-3 rounded-lg bg-ctp-base/35 p-3 text-xs">
              <span className="break-words font-medium text-ctp-text">{scenario.name}</span>
              <span className="tabular-nums text-ctp-subtext1">{formatPercent(result.preboardProbability)} main</span>
              <span className="tabular-nums text-ctp-blue">{formatPercent(result.postboardProbability)} post</span>
            </div>
          ))}
        </div>
      </details>
    )}
    <p className="mt-3 text-[11px] leading-4 text-ctp-subtext0">Exact chance of seeing at least one selected answer by each deadline. Postboard assumes every selected Sideboard copy enters and an unrelated card leaves, preserving Main Deck size. It does not verify that a chosen card answers the named plan or predict matchup win rate.</p>
  </section>;
}

function AnswerMetrics({ result }: { result: InteractionCoverageResult }) {
  return <>
    <MetricGrid items={[
      { label: "Preboard access", value: formatPercent(result.preboardProbability) },
      { label: "Postboard access", value: formatPercent(result.postboardProbability) },
      { label: "Main answers", value: result.mainCopies },
      { label: "Cards seen", value: result.seen },
    ]} />
    {result.gain > 0 && (
      <p className="rounded-lg border border-ctp-green/30 bg-ctp-green/5 p-3 text-xs text-ctp-green">
        Selected Sideboard answers add {(result.gain * 100).toFixed(1)} percentage points, assuming equal-count unrelated cards leave the Main Deck.
      </p>
    )}
  </>;
}
