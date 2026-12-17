import { championLine, competitionMatches, countCardMatch, type CardMatches, type TournamentMatches } from "@gatcg/shared";
import type { OmnidexEventBundle } from "../omnidex/cache.js";
import { resolveCard, type CardSignature } from "../cards/catalog.js";

export function standardMatches(bundles: Iterable<OmnidexEventBundle>, index: Map<string, CardSignature>): TournamentMatches {
  const cards = new Map<string, CardMatches>();
  const decks: TournamentMatches["decks"] = {};
  const seen = new Set<number>();
  const empty = new Set<string>();
  for (const bundle of bundles) {
    const { event, decklists, teams, id } = bundle;
    if (seen.has(id) || event.status !== "complete" || event.format?.toLowerCase() !== "standard"
      || !Array.isArray(decklists) || !Array.isArray(bundle.pairingsByRound)
      || !(Array.isArray(teams) ? !teams.length : teams?.error === "Not a team event.")) continue;
    seen.add(id);
    const registrations = new Map<number, { names: Set<string>; champion?: string }>();
    for (const { player, decklist } of decklists) {
      if (registrations.has(player) || !decklist.main.some(line => line.quantity > 0 && line.card.trim())) continue;
      const names = new Set<string>(), champions = new Set<string>();
      let complete = true;
      for (const section of ["main", "material"] as const) for (const line of decklist[section]) {
        if (!(line.quantity > 0)) continue;
        const card = resolveCard(index, line.card);
        if (!card) { complete = false; continue; }
        names.add(card.name);
        const champion = section === "material" && championLine(card);
        if (champion) champions.add(champion);
      }
      registrations.set(player, { names, champion: complete && champions.size === 1 ? [...champions][0] : undefined });
    }
    for (const { a, b, winner } of competitionMatches(bundle.pairingsByRound)) {
      const left = registrations.get(a), right = registrations.get(b);
      if (!left && !right) continue;
      countCardMatch(cards, left?.names ?? empty, right?.names ?? empty, winner === null ? null : winner === a ? 1 : 2);
      if (left?.champion === right?.champion) continue;
      for (const player of [a, b]) {
        if (!registrations.get(player)?.champion) continue;
        const record = decks[`${id}:${player}`] ??= [0, 0, 0];
        record[0]++;
        if (winner === player) record[1]++;
        if (winner === null) record[2]++;
      }
    }
  }
  return { cards: Object.fromEntries(cards), decks };
}
