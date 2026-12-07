import { secretChampionFromSlug, shortHash, type DeckDetailData, type SecretChampion, type SecretChampionAnalysis } from "@gatcg/shared";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";

const KEY = "analysis-secret-champions";
const URL = "/data/analysis/secret-champions.json";

export function useSecretChampionAnalysis(enabled: boolean) {
  const data = usePublishedData<SecretChampionAnalysis>(KEY, URL, enabled);
  const status = usePublishedDataStatus(KEY, URL, enabled);
  return { data, status };
}

export function useSecretChampionDecks(name: SecretChampion | undefined, enabled = true) {
  const hash = shortHash(name ?? "");
  const key = `champion-decks-${hash}`;
  const url = `/data/analysis/champion-decks/${hash}.json`;
  const data = usePublishedData<DeckDetailData>(key, url, !!name && enabled);
  const status = usePublishedDataStatus(key, url, !!name && enabled);
  return { data, status };
}

export function getSecretChampion(name: string) {
  return secretChampionFromSlug(name.replaceAll(" ", "-"));
}
