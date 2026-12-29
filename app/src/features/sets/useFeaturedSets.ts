import type { FeaturedSetGroup } from "@gatcg/shared";
import { useQuery } from "@tanstack/react-query";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../lib/db";
import { gatcgApi } from "../../lib/api/client";

export function useFeaturedSets(enabled = true) {
  const cached = useLiveQuery<FeaturedSetGroup[] | undefined>(() => enabled ? db.featuredSets.toArray() : undefined, [enabled]);
  const refresh = useQuery({
    queryKey: ["featured-sets"],
    enabled,
    retry: false,
    queryFn: async () => {
      const groups = await gatcgApi.getFeaturedSets();
      await db.transaction("rw", db.featuredSets, async () => {
        await db.featuredSets.clear();
        await db.featuredSets.bulkPut(groups);
      });
      return groups;
    },
  });
  return {
    // An empty local table does not establish that there are no published sets.
    groups: refresh.data ?? (cached?.length ? cached : undefined),
    failed: refresh.isError,
    retry: () => void refresh.refetch(),
  };
}
