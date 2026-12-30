import { useEffect, useMemo, useState } from "react";
import { collectionTotalsByCard, computeDeckCollectionStatus, locationCardKey, type CollectionEntry, type OmnidexDecklist } from "@gatcg/shared";
import { accountApi } from "../../lib/accountApi";
import { subscribeCollectionChanges } from "../../lib/collectionEvents";

export function useWorkbenchOwnership(deck?: OmnidexDecklist) {
  const enabled = Boolean(deck);
  const [entries, setEntries] = useState<CollectionEntry[] | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let revision = 0;
    async function refresh() {
      const current = ++revision;
      try {
        const result = await accountApi.collection();
        if (current === revision) setEntries(result.entries);
      } catch {
        if (current === revision) setEntries(null);
      }
    }
    void refresh();
    const unsubscribe = subscribeCollectionChanges(refresh);
    return () => { revision++; unsubscribe(); };
  }, [enabled, attempt]);

  const inventory = useMemo(() => entries ? collectionTotalsByCard(entries) : undefined, [entries]);
  const coverage = useMemo(() => {
    if (!deck || !entries) return;
    const status = computeDeckCollectionStatus(deck, entries, true);
    const byName = new Map(status.lines.map(line => [locationCardKey(line.card), line]));
    return { status, byName };
  }, [deck, entries]);
  return { inventory, coverage, failed: entries === null, retry() { setEntries(undefined); setAttempt(value => value + 1); } };
}
