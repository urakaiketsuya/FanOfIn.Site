import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import MetricGrid from "../src/components/ui/MetricGrid";
import { EngineMetrics, StageMetrics } from "../src/features/deckbuilder/components/PlanMetrics";
import { formatPercent } from "../src/lib/format";
import { computeGamePlanViews } from "../src/lib/gamePlanReadiness";

function pairs(html: string) {
  assert.match(html, /^<dl\b/);
  return Array.from(html.matchAll(/<dt[^>]*>([^<]*)<\/dt><dd[^>]*>([^<]*)<\/dd>/g), ([, label, value]) => [label, value]);
}

test("summary keeps zero, missing and optional values distinct and in order", () => {
  const html = renderToStaticMarkup(createElement(MetricGrid, { columns: 3, items: [
    { label: "Games", value: 0 },
    { label: "Win rate", value: formatPercent(null) },
    { label: "Protection", value: "Optional" },
  ] }));
  assert.deepEqual(pairs(html), [["Games", "0"], ["Win rate", "–"], ["Protection", "Optional"]]);
  assert.equal(formatPercent(0), "0.0%");
  assert.equal(formatPercent(0.394, 0), "39%");
});

test("plan summaries preserve the calculator's labels and map each probability to the right metric", () => {
  const { timing, stages } = computeGamePlanViews(60, 7, [
    { role: "enabler", copies: 8, required: 1 },
    { role: "payoff", copies: 4, required: 1 },
  ], 2, 4, "first", 1);
  const engine = renderToStaticMarkup(createElement(EngineMetrics, { result: timing, onlineLabel: "Plan online" }));
  assert.deepEqual(pairs(engine), [
    ["Plan online", formatPercent(timing.onlineProbability)],
    ["Payoff given setup", formatPercent(timing.payoffGivenSetup)],
    ["Stranded payoff", formatPercent(timing.payoffStrandedProbability)],
    ["Unused setup", formatPercent(timing.setupUnusedProbability)],
  ]);
  const stage = renderToStaticMarkup(createElement(StageMetrics, { result: stages, clogLabel: "Early payoff clog" }));
  assert.deepEqual(pairs(stage), [
    ["Early functional", formatPercent(stages.openingFunctional)],
    ["Late injection", formatPercent(stages.lateInjection)],
    ["Both stages", formatPercent(stages.stagedPlan)],
    ["Early payoff clog", formatPercent(stages.earlyClog)],
  ]);
});
