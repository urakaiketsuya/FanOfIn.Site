import type { OmnidexEvent } from "./omnidex-types.js";

export function upcomingSchedule(bundles: Iterable<{ event: OmnidexEvent }>, generatedAt: string) {
  const cutoff = Date.parse(generatedAt);
  const events = [];
  for (const { event } of bundles) {
    const { id, name, date, format, setting, host, status } = event;
    if (status === "rsvp" && Date.parse(date) > cutoff) {
      events.push({ id, name, date, format, setting, host });
    }
  }
  events.sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id - b.id);
  return { generatedAt, events };
}

export type UpcomingSchedule = ReturnType<typeof upcomingSchedule>;
