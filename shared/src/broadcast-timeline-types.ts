/**
 * Match "timelines" hand-extracted from broadcast VOD transcripts/casters' commentary of feature
 * matches (Ascent/Nationals/Worlds livestreams). This is a THIRD population, distinct from both
 * real tournament results (deck-sightings-derived datasets) and Clarent simulator telemetry
 * (simulator-types.ts): it is commentary-sourced, ASR-derived, and covers only the handful of
 * matches that got broadcast coverage — never blend it into tournament win rates, Elo, or Card
 * Impact numbers. Card names as called by casters may contain minor ASR errors; `approxLife` is a
 * caster-mentioned figure, not a hard-tracked value, so treat it as directional, not exact.
 * Published as `data/broadcast-timelines.json` — no pipeline crawler produces this, it is curated
 * by hand from source VOD transcripts.
 */
import type { OmnidexDecklist } from "./omnidex-types.js";

export interface BroadcastTimelines {
  schemaVersion: 1;
  generatedAt: string;
  matches: BroadcastTimelineMatch[];
}

export type BroadcastTimelineTag = "combo" | "swing" | "sideboard" | "ruling" | "lethal" | "stabilize";

export interface BroadcastTimelineBeat {
  /** Sequence order within the game — a narrative index, not a real turn number or timestamp. */
  order: number;
  /** Start of the supporting commentary, in absolute video seconds. Bind to the upload to prevent clip/stream offset reuse. */
  timestamp?: { videoId: string; seconds: number };
  /** Which player this beat is primarily about; "both" for beats describing an exchange. */
  actor: "p1" | "p2" | "both";
  /** Identifies a confirmed active player's turn within a game. The id is a grouping key, not a turn number. */
  turn?: {
    id: number;
    player: "p1" | "p2";
    /** Explicitly confirmed ordinal on the opening beat of this group, when available. */
    number?: number;
  };
  /** Curated summary of the play. Card mentions can include targets and responses. */
  action?: "Attack" | "Damage" | "Response" | "Level up" | "Materialize" | "Pass" | "Opening"
    | "Draw" | "Mill" | "Removal" | "Concession" | "Play" | "Effect";
  text: string;
  /** Card names as called by casters — may contain minor ASR errors, not guaranteed to match the card DB exactly. */
  cards?: string[];
  tags?: BroadcastTimelineTag[];
  /** Caster-mentioned life total at this beat, when the transcript states one explicitly. */
  approxLife?: { player: "p1" | "p2"; life: number };
}

export interface BroadcastTimelineGame {
  gameNumber: number;
  winner: "p1" | "p2" | "draw" | "unknown";
  /** One-line result, e.g. "Zeus wins" or "draw (timed out)". */
  summary: string;
  beats: BroadcastTimelineBeat[];
}

export interface BroadcastTimelinePlayer {
  id: "p1" | "p2";
  name: string;
  deck: string;
  /** Suppress event-level deck attachment when identity or the broadcast stage is unverified. */
  eventDecklist?: "unverified-identity" | "unverified-stage";
  /** A source explicitly identifying this player's list for the broadcast stage. Overrides the event's current list. */
  stageDecklist?: {
    stage: "Swiss" | "Top 8";
    playerId: number;
    sourceUrl: string;
    decklist: OmnidexDecklist;
  };
}

export interface BroadcastTimelineMatch {
  id: string;
  /** Official upload. Start offsets require evidence in the source registry; clip timestamps are not stream offsets. */
  video?: { id: string; kind: "match" | "broadcast"; startSeconds?: number };
  /** Creator uploads associated with the recap, in reading order. */
  sourceVideos?: { id: string; label: string }[];
  event: string;
  /** Omnidex event id this broadcast belongs to, when the source tournament is tracked there — lets the UI pull in real decklists/standings. Hand-matched from `event`/date/player overlap, not guaranteed for every match (e.g. untracked exhibitions like The Gauntlet's earlier rounds). */
  eventId?: number;
  round: string;
  players: [BroadcastTimelinePlayer, BroadcastTimelinePlayer];
  /** Match-level result line, e.g. "Zeus wins 2-0". */
  result: string;
  /** Sideboard-plan beats that happened between named games, not inside one — keyed by the game number they were made ahead of. */
  sideboardNotes?: { beforeGame: number; actor: "p1" | "p2" | "both"; text: string }[];
  games: BroadcastTimelineGame[];
  sourceNote: string;
}
