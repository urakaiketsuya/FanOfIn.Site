import assert from "node:assert/strict";
import test from "node:test";
import { eventDayOpen, type Trade } from "@gatcg/shared";
import { filterOffers, GENERAL_OFFERS, verifiedTradeEvent } from "../src/features/looking-for/eventTrading";

test("tournament links require one explicit ID even for identical names and dates", () => {
  const chicago = { name: "Ascent Chicago", season: 2027, month: 3, verifiedOmnidexId: 42 };
  const other = { ...chicago, verifiedOmnidexId: null };
  assert.equal(verifiedTradeEvent([other], 42), undefined);
  assert.equal(verifiedTradeEvent([chicago, other], 43), undefined);
  assert.equal(verifiedTradeEvent([chicago, other], 42), chicago);
  assert.equal(verifiedTradeEvent([chicago, chicago], 42), undefined);
  for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(verifiedTradeEvent([{ verifiedOmnidexId: id }], id), undefined);
  }
});

test("event day uses explicit instants, including start and excluding end across offsets", () => {
  const window = { startsAt: "2027-03-13T20:00:00-06:00", endsAt: "2027-03-14T04:00:00-05:00" };
  const start = Date.parse("2027-03-14T02:00:00Z"), end = Date.parse("2027-03-14T09:00:00Z");
  for (const now of [start, end - 1]) assert.ok(eventDayOpen(window, now));
  for (const now of [start - 1, end]) assert.equal(eventDayOpen(window, now), false);
  for (const startsAt of [null, "2027-03", "2027-03-13T20:00", "2027-02-30T00:00Z", window.endsAt]) {
    assert.equal(eventDayOpen({ ...window, startsAt }, start), false);
  }
  assert.equal(eventDayOpen({ ...window, endsAt: null }, start), false);
});

test("event and status filters keep general and historical offers separate, including empty results", () => {
  const event = { slug: "chicago", senderBinder: "a", recipientBinder: "b" };
  const offers: Pick<Trade, "event" | "status">[] = [
    { status: "sent" }, { event, status: "countered" }, { event, status: "cancelled" },
    { event: { ...event, slug: "chicago-2" }, status: "countered" },
  ];
  assert.deepEqual(filterOffers(offers, "", ""), offers);
  assert.deepEqual(filterOffers(offers, GENERAL_OFFERS, ""), [offers[0]]);
  assert.deepEqual(filterOffers(offers, "chicago", ""), offers.slice(1, 3));
  assert.deepEqual(filterOffers(offers, "chicago", "countered"), [offers[1]]);
  assert.deepEqual(filterOffers(offers, "unknown", ""), []);
});
