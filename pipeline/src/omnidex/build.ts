import { upcomingSchedule } from "@gatcg/shared";
import { metadataChampion } from './decklistMetadata.js';
import { buildPlayerDirectory } from './playerDirectory.js';
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  slugify,
  splitEventBrowserData,
  type OmnidexEventSummary,
  type OmnidexIndexData,
  type OmnidexJudgeSummary,
  type OmnidexPlayerSummary,
  type OmnidexSeasonSummary,
  type OmnidexTeamSighting,
} from "@gatcg/shared";
import type { OmnidexEventBundle } from "./cache.js";
import { loadCardCatalog, type CardSignature } from "../cards/catalog.js";
import { buildEventDeckSignatures } from "../analysis/decklists.js";

import { eventField } from "./eventField.js";
import { eventIdentity } from "./eventIdentity.js";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../data/omnidex");

/**
 * Pure local transform: derives the published index + player/judge rosters from `allBundles`
 * (the raw cache, populated by `crawler.ts`). Decoupled from network fetching so a re-publish
 * never needs to hit the API — only a crawl does. Takes the bundle array as a parameter rather
 * than reading the cache itself so a full pipeline run can load it once and share it with
 * `buildAnalysis`/`publishVods` instead of re-reading ~20k event files per stage.
 * A supplied catalog keeps targeted repairs and regression fixtures offline.
 */
export async function buildOmnidexIndex(allBundles: OmnidexEventBundle[], catalog?: readonly CardSignature[]): Promise<{
  index: OmnidexIndexData;
  players: OmnidexPlayerSummary[];
  judges: OmnidexJudgeSummary[];
  teams: OmnidexTeamSighting[];
}> {
  const cardIndex = new Map((catalog ?? await loadCardCatalog()).map((card) => [card.name, card]));
  const catalogNames = new Set([...cardIndex.keys()].map(name => name.trim().toLowerCase()));
  const events: OmnidexEventSummary[] = [];
  const seasonsById = new Map<number, OmnidexSeasonSummary>();
  const judgesById = new Map<number, OmnidexJudgeSummary>();
  const teams: OmnidexTeamSighting[] = [];

  for (const bundle of allBundles) {
    if (bundle.event.status !== "complete") continue;
    const { event, players, judges } = bundle;

    const publicDecklists = "error" in bundle.decklists ? [] : bundle.decklists;
    const signatures = buildEventDeckSignatures(publicDecklists, cardIndex);
    const identities = new Map<number, { championName: string | null }>(signatures);
    for (const metadata of Array.isArray(bundle.decklistMetadata) ? bundle.decklistMetadata : []) {
      if (players.some(player => player.id === metadata.player) && !identities.get(metadata.player)?.championName) {
        identities.set(metadata.player, { championName: metadataChampion(metadata) });
      }
    }
    const championNames = [...new Set([...identities.values()].map(value => value.championName).filter((name): name is string => Boolean(name)))].sort();
    events.push({
      id: event.id,
      name: event.name,
      date: event.date,
      format: event.format,
      status: event.status,
      structure: event.structure,
      type: event.type,
      category: event.category,
      ranked: event.ranked,
      decklists: event.decklists,
      playerCount: event.players.length,
      seasonId: event.season?.id ?? null,
      seasonName: event.season?.name ?? null,
      seasonSlug: event.season ? slugify(event.season.name) : null,
      hostName: event.host?.name ?? "",
      hostId: event.host?.id ?? 0,
      hostAddress: event.host?.address ?? "",
      hostCountry: event.host?.addressCountryCode ?? "??",
      setting: event.setting,
      url: event.url,
      participantNames: [...new Set(players.map((player) => player.username).filter(Boolean))].sort(),
      championNames,
      publicDecklistCount: publicDecklists.length,
      topPlayerIdentity: eventIdentity(players, identities),
      fieldComposition: eventField(bundle, signatures, catalogNames),
    });

    if (event.season && !seasonsById.has(event.season.id)) {
      seasonsById.set(event.season.id, {
        id: event.season.id,
        name: event.season.name,
        slug: slugify(event.season.name),
        dateStart: event.season.dateStart,
        dateEnd: event.season.dateEnd,
      });
    }

    if (!("error" in judges)) {
      for (const judge of judges) {
        const existing = judgesById.get(judge.id);
        if (existing) {
          existing.username = judge.username;
          existing.country = judge.country;
          existing.emblem = judge.emblem;
          existing.judgeLevel = Math.max(existing.judgeLevel, judge.judgeLevel);
          existing.judgeExperience = Math.max(existing.judgeExperience, judge.judgeExperience);
          if (!existing.eventIds.includes(event.id)) existing.eventIds.push(event.id);
        } else {
          judgesById.set(judge.id, {
            id: judge.id,
            username: judge.username,
            country: judge.country,
            emblem: judge.emblem,
            judgeLevel: judge.judgeLevel,
            judgeExperience: judge.judgeExperience,
            eventIds: [event.id],
          });
        }
      }
    }

    if (!("error" in bundle.teams)) {
      for (const team of bundle.teams) {
        if (team.players.length === 0) continue; // registered but never fielded a lineup
        teams.push({
          eventId: event.id,
          eventName: event.name,
          eventDate: event.date,
          eventCategory: event.category,
          seasonId: event.season?.id ?? null,
          seasonName: event.season?.name ?? null,
          teamName: team.name,
          finalPlacement: team.finalPlacement,
          players: team.players.map((p) => ({ id: p.id, slot: p.slot })),
        });
      }
    }
  }

  events.sort((a, b) => a.date.localeCompare(b.date));
  teams.sort((a, b) => b.eventDate.localeCompare(a.eventDate));

  return {
    index: { generatedAt: new Date().toISOString(), events, seasons: Array.from(seasonsById.values()) },
    players: buildPlayerDirectory(allBundles),
    judges: Array.from(judgesById.values()),
    teams,
  };
}

export async function writeEventBrowserData(index: OmnidexIndexData): Promise<void> {
  const { summaries, search } = splitEventBrowserData(index);
  await writeFile(path.join(DATA_DIR, "browse.json"), JSON.stringify(summaries), "utf8");
  await writeFile(path.join(DATA_DIR, "search.json"), JSON.stringify(search), "utf8");
}

export async function writeOmnidexData(
  index: OmnidexIndexData,
  players: OmnidexPlayerSummary[],
  judges: OmnidexJudgeSummary[],
  teams: OmnidexTeamSighting[],
  bundles: readonly OmnidexEventBundle[],
): Promise<void> {
  const eventsOutDir = path.join(DATA_DIR, "events");
  await mkdir(eventsOutDir, { recursive: true });
  await writeEventBrowserData(index);
  await writeFile(path.join(DATA_DIR, "upcoming.json"), JSON.stringify(upcomingSchedule(bundles, index.generatedAt)), "utf8");
  await writeFile(path.join(DATA_DIR, "index.json"), JSON.stringify(index), "utf-8");
  await writeFile(path.join(DATA_DIR, "players.json"), JSON.stringify({ generatedAt: index.generatedAt, players }), "utf-8");
  await writeFile(path.join(DATA_DIR, "judges.json"), JSON.stringify({ generatedAt: index.generatedAt, judges }), "utf-8");
  await writeFile(path.join(DATA_DIR, "teams.json"), JSON.stringify({ generatedAt: index.generatedAt, teams }), "utf-8");

  // Publish per-event bundles as small standalone files, fetched on-demand by event pages (Phase 8).
  for (const bundle of bundles) {
    await writeFile(path.join(eventsOutDir, `${bundle.id}.json`), JSON.stringify(bundle), "utf-8");
  }
}
