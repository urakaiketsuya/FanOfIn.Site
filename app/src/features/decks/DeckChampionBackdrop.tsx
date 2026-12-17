import { SECRET_CHAMPION_SOCIAL, secretDeckChampion, type Card, type OmnidexDecklist } from "@gatcg/shared";
import CardImage from "../../components/CardImage";
import { cardImagePath } from "../../lib/previewCards";
import { findDeckChampionName } from "../../lib/ttsExport";
import { deckAccent, identityStyle } from "../account/deckAppearance";
import { useChampionCardImages } from "../players/useChampionCardImages";

export default function DeckChampionBackdrop({ mode, decklist, cardsByName, championName }: {
  mode: "parallax" | "static";
  decklist: OmnidexDecklist;
  cardsByName: Map<string, Card>;
  championName?: string | null;
}) {
  const leadName = findDeckChampionName(decklist.material, cardsByName);
  const family = (leadName ?? championName)?.split(",")[0].trim();
  const fallback = useChampionCardImages(family ? [family] : []);
  const leadCard = leadName ? cardsByName.get(leadName) : undefined;
  const secret = secretDeckChampion(decklist);
  const image = (secret && SECRET_CHAMPION_SOCIAL[secret].path)
    || cardImagePath(leadCard)
    || cardImagePath(family ? fallback.get(family) : undefined);
  const motion = mode === "parallax" ? "motion-safe:sticky motion-safe:top-16" : "";

  return <div data-component="DeckChampionBackdrop" aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10" style={identityStyle(deckAccent(secret ?? family ?? null))}>
    <div className={`relative h-[min(38svh,18rem)] overflow-hidden sm:h-[min(58svh,36rem)] rounded-xl ${motion}`}>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--identity-accent)_28%,transparent),transparent_66%)]" />
      {image && <div className="absolute inset-y-0 end-0 w-[85%] overflow-hidden opacity-55 mask-[linear-gradient(to_right,transparent,black_68%)] sm:w-[75%]">
        <CardImage image={image} alt="" className="absolute start-1/2 top-1/2 w-[116%] max-w-none -translate-x-1/2 -translate-y-[33%] [&[role=img]]:hidden" />
      </div>}
      <div className="absolute inset-0 bg-linear-to-b from-ctp-base/35 via-ctp-base/45 to-ctp-base" />
    </div>
  </div>;
}
