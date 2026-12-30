import RateBar from "../../components/RateBar";
import { cardAdoption, type CardAdoptionPeriods, type CardStat } from "@gatcg/shared";
import Section from "../../components/ui/Section";

/** Published, adjacent equal-length populations; never infer zero from a missing card. */
export default function CardAdoptionReport({ card, periods }: {
  card?: Pick<CardStat, "recentDeckCount" | "priorDeckCount">;
  periods?: CardAdoptionPeriods;
}) {
  const result = card && cardAdoption(card, periods);
  return <Section className="mt-4" heading="dense" title="Tournament adoption">
    {result && periods && card ? <>
      <div className="mt-2 space-y-3">
        {(["prior", "recent"] as const).map(key => {
          const period = periods[key];
          const lastDate = new Date(Date.parse(period.end) - 86_400_000).toISOString().slice(0, 10);
          const count = key === "prior" ? card.priorDeckCount : card.recentDeckCount;
          return <RateBar key={key} label={`${period.start.slice(0, 10)} – ${lastDate}`} rate={result[key]}
            accent={key === "prior" ? "bg-ctp-overlay1" : "bg-ctp-blue"} detail={`${count} of ${period.decks} lists`} />;
        })}
      </div>
    </> : <p className="text-sm text-ctp-subtext0">Adoption data unavailable.</p>}
  </Section>;
}
