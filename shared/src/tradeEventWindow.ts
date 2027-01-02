// A catalog month or a date in the browser's local time cannot authorize event day.
function instant(value: string | null): number {
  if (!value || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return NaN;
  const date = value.slice(0, 10);
  const midnight = Date.parse(date);
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return NaN;
  return Date.parse(value);
}

export function eventDayOpen(event: { startsAt: string | null; endsAt: string | null }, now = Date.now()): boolean {
  return instant(event.startsAt) <= now && now < instant(event.endsAt);
}
