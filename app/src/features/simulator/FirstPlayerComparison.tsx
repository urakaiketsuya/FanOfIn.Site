import type { SimulatorSummary } from "@gatcg/shared";
import Section from "../../components/ui/Section";
import { wilsonInterval } from "../../lib/wilsonInterval";

const percent = new Intl.NumberFormat("en", { style: "percent", minimumFractionDigits: 1 });

export default function FirstPlayerComparison({ data }: { data: SimulatorSummary }) {
  const gao = data.matchSources?.find(source => source.sourceId === "gao");
  const sources = [
    { label: "GAO", stats: gao },
    { label: "Clarent telemetry", stats: data },
  ];
  if (!sources.some(({ stats }) => stats?.firstPlayer.games)) return null;
  return <Section heading="dense" title="How often does the first player win?" className="mt-6">
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {sources.map(({ label, stats }) => {
        if (!stats?.firstPlayer.games) return null;
        const { games, wins } = stats.firstPlayer;
        const rate = wins / games;
        const { lower, upper } = wilsonInterval(rate, games, 1.96);
        return <div key={label} className="rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4 text-sm tabular-nums">
          <h3 className="font-medium">{label}</h3>
          <p className="mt-2"><strong className="mr-2 text-xl">{percent.format(rate)}</strong>{wins} wins in {games} games</p>
          <div aria-hidden="true" className="relative my-4 h-2 rounded-full bg-ctp-surface1">
            <div className="absolute h-full rounded-full bg-ctp-blue" style={{ left: percent.format(Math.max(0, lower)), width: percent.format(upper - lower) }} />
            <div className="absolute -top-1 left-1/2 h-4 border-l border-ctp-text" />
            <div className="absolute -top-0.5 size-3 -translate-x-1/2 rounded-full border-2 border-ctp-base bg-ctp-text" style={{ left: percent.format(rate) }} />
          </div>
          <p>95% interval · {percent.format(Math.max(0, lower))}–{percent.format(upper)}</p>
          <p className="text-ctp-subtext1">{lower <= 0.5 && upper >= 0.5 ? "Includes 50%" : lower > 0.5 ? "Above 50%" : "Below 50%"}
            {typeof stats.avgTurns === "number" && <> · {stats.avgTurns.toFixed(1)} turns on average</>}</p>
        </div>;
      })}
    </div>
  </Section>;
}
