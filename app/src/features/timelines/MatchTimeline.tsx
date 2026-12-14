import PageHeader from "../../components/ui/PageHeader";
import Button from "../../components/ui/Button";
import { replaySteps } from "./replay";
import { useMemo, useState } from "react";
import { usePublishedData } from "../../lib/sync/usePublishedData";
import { timelineMatchup } from "@gatcg/shared";
import type { BroadcastEventMaps } from "@gatcg/shared";
import type { Card } from "@gatcg/shared";
import type { BroadcastTimelineBeat, BroadcastTimelineGame, BroadcastTimelineMatch, BroadcastTimelineTag } from "@gatcg/shared";
import Panel from "../../components/ui/Panel";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { Link } from "react-router-dom";
import { useTabParam } from "../../lib/useTabParam";
import MatchIdentity from "./MatchIdentity";
import { useTimelineChampions, roundLabel } from "./champions";

import CardMentions from "./CardMentions";
import SideboardNotes from "./SideboardNotes";
import { useCardsByMentions } from "./data";
import { beatVideoLink } from "./matchVideoUrl";

const ACTOR_COLOR: Record<"p1" | "p2" | "both", string> = {
  p1: "border-ctp-blue bg-ctp-blue",
  p2: "border-ctp-mauve bg-ctp-mauve",
  both: "border-ctp-subtext0 bg-ctp-subtext0",
};

const ACTOR_TEXT: Record<"p1" | "p2" | "both", string> = {
  p1: "text-ctp-blue",
  p2: "text-ctp-mauve",
  both: "text-ctp-subtext0",
};

const TAG_LABEL: Record<BroadcastTimelineTag, string> = {
  combo: "Combo",
  swing: "Swing",
  sideboard: "Sideboard",
  ruling: "Ruling",
  lethal: "Lethal",
  stabilize: "Stabilize",
};

const TAG_CLASS: Record<BroadcastTimelineTag, string> = {
  combo: "border-ctp-mauve/40 bg-ctp-mauve/10 text-ctp-mauve",
  swing: "border-ctp-yellow/40 bg-ctp-yellow/10 text-ctp-yellow",
  sideboard: "border-ctp-teal/40 bg-ctp-teal/10 text-ctp-teal",
  ruling: "border-ctp-red/40 bg-ctp-red/10 text-ctp-red",
  lethal: "border-ctp-red/40 bg-ctp-red/10 text-ctp-red",
  stabilize: "border-ctp-green/40 bg-ctp-green/10 text-ctp-green",
};

function BeatRow({ beat, match, playerName, cardsByName }: { beat: BroadcastTimelineBeat; match: BroadcastTimelineMatch; playerName: (a: "p1" | "p2" | "both") => string; cardsByName: Map<string, Card> }) {
  const timestamp = beatVideoLink(beat, match.video, match.sourceVideos);
  return (
    <li className="relative pb-8 pl-5 sm:pl-8 last:pb-0">
      <span className="absolute left-0 top-0 bottom-0 w-px bg-ctp-surface1" aria-hidden="true" />
      <span className={`absolute left-0 top-1 h-3 w-3 -translate-x-1/2 rounded-full border-2 bg-ctp-base ${ACTOR_COLOR[beat.actor]}`} aria-hidden="true" />
      <div className="flex flex-wrap items-center gap-2">
        {timestamp && <a href={timestamp.url} target="_blank" rel="noopener noreferrer" aria-label={`Watch play at ${timestamp.label} (opens in a new tab)`} className="inline-flex min-h-control min-w-control items-center justify-center gap-1 rounded px-2 text-xs font-medium tabular-nums text-ctp-blue hover:bg-ctp-blue/10 focus-visible:outline-2 focus-visible:outline-ctp-blue"><span aria-hidden="true">▶</span>{timestamp.label}</a>}
        <span className={`text-xs font-semibold uppercase tracking-wide ${ACTOR_TEXT[beat.actor]}`}>{playerName(beat.actor)}</span>
        {beat.action && <span className="rounded-full bg-ctp-surface0 px-2 py-1 text-xs font-medium">{beat.action}</span>}
        {beat.tags?.slice(0, 1).map((tag) => (
          <span key={tag} className={`rounded-full border px-2 py-0.5 text-xs font-medium ${TAG_CLASS[tag]}`}>
            {TAG_LABEL[tag]}
          </span>
        ))}
        {beat.approxLife && (
          <span className="rounded-full border border-ctp-surface1 px-2 py-0.5 text-xs font-medium text-ctp-subtext1">
            {playerName(beat.approxLife.player)}: ≈{beat.approxLife.life} life
          </span>
        )}
      </div>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-ctp-text">{beat.text}</p>
      {beat.cards && beat.cards.length > 0 && <CardMentions names={beat.cards} cardsByName={cardsByName} />}
    </li>
  );
}

function GameTimeline({
  game,
  match,
  playerName,
  cardsByName,
}: {
  game: BroadcastTimelineGame;
  match: BroadcastTimelineMatch;
  playerName: (a: "p1" | "p2" | "both") => string;
  cardsByName: Map<string, Card>;
}) {
  const steps = replaySteps(game.beats);
  const turnCount = steps.filter(([beat]) => beat.turn).length;
  const [mode, setMode] = useTabParam("mode", ["all", "replay"] as const, "all");
  const [position, setPosition] = useState(0);
  const index = Math.min(position, steps.length - 1);
  const replay = mode === "replay" && steps.length > 1;
  const title = ([{ turn }]: BroadcastTimelineBeat[]) => {
    if (!turn) return "Highlight";
    const name = playerName(turn.player);
    return turn.number != null ? `Turn ${turn.number} · ${name}` : `${name}’s turn`;
  };
  return (
    <Panel elevation={1} padding="md">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold">Game {game.gameNumber}</h3>
          <p className="text-xs text-ctp-subtext1">
            {turnCount > 0 ? `${turnCount} confirmed ${turnCount === 1 ? "turn" : "turns"}` : "Highlights only"}
          </p>
        </div>
        {steps.length > 1 && <Button onClick={() => setMode(replay ? "all" : "replay")}>
          {replay ? "Show all" : "Step through"}
        </Button>}
      </div>
      {!replay && <p className="mb-5 text-sm text-ctp-subtext1">{game.summary}</p>}
      {!steps.length && <p className="text-sm text-ctp-subtext1">No plays recorded.</p>}
      {replay && <div className="mb-5 space-y-2">
        <select aria-label="Jump to replay step" value={index} onChange={e => setPosition(Number(e.target.value))}
          className="min-h-control w-full min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-sm focus-visible:outline-2 focus-visible:outline-ctp-blue">
          {steps.map((step, i) => {
            const [first] = step;
            const time = beatVideoLink(first, match.video, match.sourceVideos);
            return <option key={first.order} value={i}>
              {time?.label ?? `Step ${i + 1}`} · {first.turn ? title(step) : playerName(first.actor)}
            </option>;
          })}
        </select>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <Button size="sm" disabled={index === 0} onClick={() => setPosition(index - 1)}>Previous</Button>
          <span role="status" className="text-xs tabular-nums text-ctp-subtext1">
            <span className="sr-only">Step </span>{index + 1} / {steps.length}
            <span className="sr-only"> · {title(steps[index])}</span>
          </span>
          <Button size="sm" variant="primary" disabled={index === steps.length - 1} onClick={() => setPosition(index + 1)}>Next</Button>
        </div>
      </div>}
      <div className="space-y-6">
        {(replay ? [steps[index]] : steps).map(beats => {
          const { order, turn } = beats[0];
          return <div key={order}>
            {(turn || turnCount > 0 || replay) && <h4 className={`mb-3 border-b border-ctp-surface1 pb-2 text-sm font-semibold [overflow-wrap:anywhere] ${turn ? ACTOR_TEXT[turn.player] : "text-ctp-subtext1"}`}>
              {title(beats)}
            </h4>}
            <ol start={order}>
              {beats.map(beat => <BeatRow key={beat.order} beat={beat} match={match} playerName={playerName} cardsByName={cardsByName} />)}
            </ol>
          </div>;
        })}
      </div>
      {replay && index === steps.length - 1 && <p className="mt-5 border-t border-ctp-surface1 pt-4 text-sm">{game.summary}</p>}
    </Panel>
  );
}

export function MatchTimelineHeader({ match }: { match: BroadcastTimelineMatch }) {
  const champions = useTimelineChampions(true);
  const maps = usePublishedData<BroadcastEventMaps>("broadcast-events", "/data/broadcast-events.json", true, true);
  const pairing = maps?.events.find(event => event.id === match.eventId)?.stages.flatMap(stage => stage.matches).find(pair => pair.recapId === match.id);
  const officialWinner = pairing?.players.find(player => player.id === pairing.winner);
  const winner = officialWinner
    ? match.players.find(player => player.name.toLowerCase() === officialWinner.name.toLowerCase())?.id
    : match.players.find(player => match.result.toLowerCase().startsWith(`${player.name.toLowerCase()} wins `))?.id;
  const spirits = Object.fromEntries((pairing?.players ?? []).map(player => [player.name.toLowerCase(), player.spirits ?? []]));
  return <div className="max-w-3xl rounded-2xl border border-ctp-surface1 bg-ctp-mantle p-4 sm:p-6">
    <PageHeader
      spacing="contained"
      title={timelineMatchup(match)}
      description={`${roundLabel(match.round)} · ${match.games.length} ${match.games.length === 1 ? "game covered" : "games covered"}`}
      actions={<Link to={`/timelines?event=${encodeURIComponent(String(match.eventId ?? match.event))}`} className="inline-flex min-h-control items-center text-sm text-ctp-blue hover:underline">{match.event}</Link>}
    />
    <div className="mt-5"><MatchIdentity key={match.id} match={match} champions={champions} spirits={spirits} linked animate={!!champions && !!maps} winner={winner} /></div>
    <p className="mt-5 border-t border-ctp-surface1 pt-4 text-center text-lg font-semibold">{match.result}</p>
  </div>;
}

export default function MatchTimeline({ match }: { match: BroadcastTimelineMatch }) {
  const playerName = (actor: "p1" | "p2" | "both") =>
    actor === "both" ? "Both" : match.players.find((p) => p.id === actor)?.name ?? actor;

  const allCardNames = useMemo(
    () => match.games.flatMap((game) => game.beats.flatMap((beat) => beat.cards ?? [])),
    [match],
  );
  const cardsByName = useCardsByMentions(allCardNames);

  const gameKeys = match.games.map(game => String(game.gameNumber));
  const [activeGame, setActiveGame] = useTabParam("game", gameKeys, gameKeys[0] ?? "1");
  const baseId = `games-${match.id}`;
  return <div data-component="MatchTimeline" className="grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
    <nav aria-label="Games" className="lg:sticky lg:top-20">
      <Tabs baseId={baseId} variant="pill" wrap label="Game" active={activeGame} onChange={setActiveGame}
        tabs={match.games.map(game => ({ key: String(game.gameNumber), label: `Game ${game.gameNumber} · ${game.winner === "unknown" ? "Outcome unconfirmed" : game.winner === "draw" ? "Draw" : playerName(game.winner)}` }))} />
    </nav>
    <div className="min-w-0 max-w-3xl">
      {match.games.length === 0 && <p className="text-sm text-ctp-subtext1">No game recap available.</p>}
      {match.games.map(game => <TabPanel key={`${match.id}-${game.gameNumber}`} baseId={baseId} tab={String(game.gameNumber)} active={activeGame}>
        <SideboardNotes match={match} gameNumber={game.gameNumber} />
        <GameTimeline game={game} match={match} playerName={playerName} cardsByName={cardsByName} />
      </TabPanel>)}
      <footer className="mt-6 text-xs text-ctp-subtext0"><p>{match.sourceNote}</p><Link to="/methodology" className="inline-flex min-h-control items-center text-ctp-blue">About broadcast recaps</Link></footer>
    </div>
  </div>;
}
