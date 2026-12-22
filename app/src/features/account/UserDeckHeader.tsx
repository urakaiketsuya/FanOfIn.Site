import "./UserDeckHeader.css";
import { findDeckChampionName } from "../../lib/ttsExport";
import DisclosureChevron from "../../components/DisclosureChevron";
import { SECRET_CHAMPION_SOCIAL, SECRET_CHAMPIONS, secretDeckChampion, type DeckFormat, type DeckVisibility, type OmnidexDecklist } from "@gatcg/shared";
import type { ReactNode } from "react";
import CardImage from "../../components/CardImage";
import { cardImagePath } from "../../lib/previewCards";
import { useCardsByNames } from "../events/useCardsByNames";
import { Link } from "react-router-dom";
import { deckAccent, identityStyle } from "./deckAppearance";
import { useChampionCardImages } from "../players/useChampionCardImages";

interface Props {
  title: string;
  championName: string | null;
  format: DeckFormat;
  eyebrow?: ReactNode;
  description?: string;
  versionNumber?: number;
  visibility?: DeckVisibility;
  decklist?: OmnidexDecklist;
  /** Optional tournament or source statistics below the shared champion and format metadata. */
  statLine?: ReactNode;
  actions?: ReactNode;
  socialActions?: ReactNode;
  titleAction?: ReactNode;
}

export default function UserDeckHeader({ title, championName, format, eyebrow, description, versionNumber, visibility, statLine, decklist, actions, socialActions, titleAction }: Props) {
  const secret = decklist && secretDeckChampion(decklist);
  const secretCardName = secret ? SECRET_CHAMPIONS[secret] : undefined;
  const championImages = useChampionCardImages(championName ? [championName] : []);
  const exactCards = useCardsByNames([...(secretCardName ? [secretCardName] : []), ...(decklist?.material.map(line => line.card) ?? []), ...(championName ? [championName] : [])]);
  const leadName = decklist ? findDeckChampionName(decklist.material, exactCards) : null;
  const championCard = secretCardName ? exactCards.get(secretCardName) : (leadName ? exactCards.get(leadName) : undefined) ?? (championName ? exactCards.get(championName) ?? championImages.get(championName) : undefined);

  const portrait = secret ? SECRET_CHAMPION_SOCIAL[secret] : undefined;
  const image = portrait?.path ?? cardImagePath(championCard);
  const displayName = portrait?.name ?? championCard?.name ?? championName ?? "Unknown champion";

  return <header data-component="UserDeckHeader" className="deck-panorama identity-surface" style={identityStyle(deckAccent(secret ?? championName))}>
    {image && <div className="deck-panorama-art" aria-hidden="true">
      <CardImage image={image} alt="" className="deck-panorama-crop" loading="eager" />
    </div>}
    <div className="deck-panorama-content min-w-0 px-4 py-3 sm:px-6 sm:py-5">
      {eyebrow && <div className="mb-1 break-words text-sm text-ctp-subtext1 [&_a]:inline-flex [&_a]:min-h-control [&_a]:items-center">{eyebrow}</div>}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h1 className="min-w-0 break-words text-[1.65rem] font-bold leading-tight text-ctp-text sm:text-4xl">{title}</h1>
        {titleAction}
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3">
        {championCard ? <Link to={`/cards/${championCard.slug}`} className="inline-flex min-h-control min-w-0 items-center break-words text-sm font-medium text-ctp-blue hover:underline">{displayName}</Link> : <span className="inline-flex min-h-control items-center text-sm text-ctp-subtext1">{displayName}</span>}
        <span className="text-xs text-ctp-subtext1">{format}{versionNumber ? ` · Version ${versionNumber}` : ""}</span>
        {visibility && <span className="rounded-full border border-ctp-surface1 bg-ctp-base/60 px-3 py-1 text-xs capitalize text-ctp-subtext1">{visibility}</span>}
      </div>
      {statLine && <p className="break-words text-sm text-ctp-subtext1">{statLine}</p>}
      {socialActions && <div role="group" aria-label="Deck social actions" className="flex flex-wrap items-center gap-1 [&>button:first-child]:pl-0">{socialActions}</div>}
      {actions && <div className="deck-panorama-actions relative mt-1 flex flex-wrap items-center gap-2 [&>details[data-action-menu]]:static">{actions}</div>}
      {description && <details className="group mt-1 max-w-3xl"><summary className="inline-flex min-h-control items-center cursor-pointer list-none text-sm font-medium text-ctp-blue [&::-webkit-details-marker]:hidden">About this deck <DisclosureChevron className="ml-1 inline-block transition-transform group-open:rotate-180" /></summary><p className="whitespace-pre-wrap break-words pb-1 text-sm leading-6 text-ctp-subtext1">{description}</p></details>}
    </div>
  </header>;
}
