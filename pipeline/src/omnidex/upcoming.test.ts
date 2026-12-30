import assert from "node:assert/strict";
import test from "node:test";
import { upcomingSchedule, type OmnidexEvent } from "@gatcg/shared";

test("upcoming schedule only includes future RSVPs in start order", () => {
  const bundle = (id: number, date: string, status = "rsvp") => ({
    event: { id, date, status } as OmnidexEvent,
  });
  const result = upcomingSchedule([
    bundle(1, "2026-12-04"),
    bundle(2, "2026-12-03", "canceled"),
    bundle(3, "2026-12-02"),
    bundle(4, "2026-12-01"),
    bundle(5, "2026-12-03"),
    bundle(6, "invalid"),
    bundle(7, "2026-12-04", "complete"),
  ], "2026-12-02T00:00:00Z");
  assert.deepEqual(result.events.map(event => event.id), [5, 1]);
});
