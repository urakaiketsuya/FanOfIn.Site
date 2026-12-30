import { artTagImages } from "./artTagLinks";
import { useQuery } from "@tanstack/react-query";
import { accountApi } from "../../lib/accountApi";
import { useCardCatalog } from "./useCardCatalog";
import { useMemo } from "react";
import { buildCardTagLookup, directoryAliases, directoryTags, resolveTag, normalizeCardTags, type CardTagsData, type CardTagLookup } from "@gatcg/shared";
import { usePublishedData, usePublishedDataStatus } from "../../lib/sync/usePublishedData";

export type { CardTagLookup } from "@gatcg/shared";

export function useCardTags() {
  const raw = usePublishedData<CardTagsData>("community-card-tags", "/data/community/card-tags.json");
  const status = usePublishedDataStatus("community-card-tags", "/data/community/card-tags.json");
  const catalog = useCardCatalog();
  const local = useQuery({ queryKey: ["card-tag-overrides"], queryFn: accountApi.cardTagOverrides, staleTime: 60_000, retry: false });
  const directory = local.data?.directory;
  const aliases = useMemo(() => directoryAliases(directory), [directory]);
  const data = useMemo(() => {
    if (!raw) return undefined;
    if (!aliases.size && !local.data?.overrides.length) return normalizeCardTags(raw);
    return directoryTags(raw, local.data?.overrides ?? [], catalog, aliases);
  }, [raw, local.data, catalog, aliases]);
  const lookup = useMemo(() => (data ? { ...buildCardTagLookup(data), aliases, directory } : undefined), [data, aliases, directory]);
  // Tags added by approved site contributions, newest first (the server returns rows in insertion order).
  const recent = useMemo(() => [...new Set((local.data?.overrides ?? []).filter(row => row.action === "add").map(row => resolveTag(row.tag, aliases)))].reverse(), [local.data, aliases]);
  return { data, lookup, status, local, recent };
}

export function useArtTagImages(lookup: CardTagLookup | undefined) {
  const cards = useCardCatalog();
  return useMemo(() => artTagImages(cards, lookup), [cards, lookup]);
}
