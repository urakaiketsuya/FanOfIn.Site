import type { OmnidexEventBundle } from "../../lib/db";
import { fetchPublished } from "../../lib/sync/fetchPublished";
import { isApiErrorBody } from "../../lib/api/client";

export async function publishedEvent(id: number, signal: AbortSignal): Promise<OmnidexEventBundle> {
  const response = await fetchPublished(`/data/omnidex/events/${id}.json`, { signal });
  if (!response.ok) throw new Error("Published event unavailable");
  const bundle: OmnidexEventBundle = await response.json();
  // Optional Omnidex resources can contain an API error instead of a list.
  if (bundle?.id !== id || bundle.event?.id !== id || !bundle.event.host ||
      !Array.isArray(bundle.players) || !Number.isFinite(Date.parse(bundle.fetchedAt)) ||
      (!isApiErrorBody(bundle.standings) && !Array.isArray(bundle.standings?.standings)) ||
      ![bundle.teams, bundle.judges, bundle.decklists].every(value => Array.isArray(value) || isApiErrorBody(value)) ||
      bundle.statistics == null) throw new Error("Invalid published event");
  return bundle;
}
