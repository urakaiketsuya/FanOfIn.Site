import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db, type OmnidexEventBundle } from "../../lib/db";
import { publishedEvent } from "./publishedEvent";
import { gatcgApi, ApiError } from "../../lib/api/client";

interface EventBundleState {
  bundle: OmnidexEventBundle | undefined;
  loading: boolean;
  error: string | null;
}

/** Cache-first (instant render for previously-viewed events), always refreshes from the network in the background. */
export function useEventBundle(eventId: number): EventBundleState {
  const cached = useLiveQuery(() => db.omnidexEvents.get(eventId), [eventId]);
  const [error, setError] = useState<string | null>(null);
  const [finishedId, setFinishedId] = useState<number>();
  const [snapshot, setSnapshot] = useState<OmnidexEventBundle>();

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setFinishedId(undefined);
    setSnapshot(undefined);
    const controller = new AbortController();

    (async () => {
      try {
        const [event, players, standings, judges, teams, decklists, statistics] = await Promise.all([
          gatcgApi.getOmnidexEvent(eventId),
          gatcgApi.getOmnidexPlayers(eventId),
          gatcgApi.getOmnidexStandings(eventId),
          gatcgApi.getOmnidexJudges(eventId),
          gatcgApi.getOmnidexTeams(eventId),
          gatcgApi.getOmnidexDecklists(eventId),
          gatcgApi.getOmnidexStatistics(eventId),
        ]);
        if (cancelled) return;
        await db.omnidexEvents.put({
          id: eventId,
          event,
          players,
          standings,
          judges,
          teams,
          decklists,
          statistics,
          fetchedAt: new Date().toISOString(),
        });
      } catch (err) {
        if (cancelled) return;
        try {
          const published = await publishedEvent(eventId, controller.signal);
          if (!cancelled) setSnapshot(published);
          return;
        } catch {
          if (cancelled) return;
        }
        setError(err instanceof ApiError && err.status === 404 ? `Event ${eventId} not found.` : "Failed to load event.");
        console.error(`failed to load omnidex event ${eventId}`, err);
      } finally {
        if (!cancelled) setFinishedId(eventId);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [eventId]);

  // Dexie can retain the previous query result while the route changes.
  const saved = cached?.id === eventId ? cached : undefined;
  const published = snapshot?.id === eventId ? snapshot : undefined;
  const bundle = published && (!saved || published.fetchedAt > saved.fetchedAt) ? published : saved;
  return { bundle, loading: !bundle && finishedId !== eventId, error };
}
