import type { AchievementsData } from "@gatcg/shared";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";

const KEY = "analysis-achievements";
const URL = "/data/analysis/achievements.json";

export function useAchievementsData(): AchievementsData | undefined {
  return usePublishedData<AchievementsData>(KEY, URL);
}

export function useAchievementsStatus() {
  return usePublishedDataStatus(KEY, URL);
}
