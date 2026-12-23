/** @jsxRuntime automatic */
import MetricGrid from "../../../components/ui/MetricGrid";
import type { EngineBalanceResult } from "../../../lib/engineBalance";
import { formatPercent } from "../../../lib/format";
import type { StageDrawResult } from "../../../lib/stageDrawQuality";

export function EngineMetrics({ result, onlineLabel }: { result: EngineBalanceResult; onlineLabel: string }) {
  return <MetricGrid items={[
    { label: onlineLabel, value: formatPercent(result.onlineProbability) },
    { label: "Payoff given setup", value: formatPercent(result.payoffGivenSetup) },
    { label: "Stranded payoff", value: formatPercent(result.payoffStrandedProbability) },
    { label: "Unused setup", value: formatPercent(result.setupUnusedProbability) },
  ]} />;
}

export function StageMetrics({ result, clogLabel }: { result: StageDrawResult; clogLabel: string }) {
  return <MetricGrid items={[
    { label: "Early functional", value: formatPercent(result.openingFunctional) },
    { label: "Late injection", value: formatPercent(result.lateInjection) },
    { label: "Both stages", value: formatPercent(result.stagedPlan) },
    { label: clogLabel, value: formatPercent(result.earlyClog) },
  ]} />;
}
