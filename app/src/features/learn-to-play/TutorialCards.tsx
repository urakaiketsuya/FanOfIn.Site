import { useState } from "react";
import { Link } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import DialogSheet from "../../components/ui/DialogSheet";
import type { TutorialCard } from "./cardMentions";

export function Face({ card }: { card: TutorialCard }) {
  return <div className="pointer-events-none">
    <CardArtTile card={undefined} name={card.name} imagePath={card.printing ?? `/images/spoilers/${card.image ?? card.slug + ".webp"}`} loading="eager" />
  </div>;
}

function LargeCard({ card }: { card: TutorialCard }) {
  return <div className="mx-auto mt-2 max-w-64 text-center">
    <Face card={card} />
    <Link to={`/cards/${card.slug}`} className="inline-flex min-h-12 items-center rounded text-sm font-semibold text-ctp-blue underline focus-visible:outline-2">{card.name}</Link>
  </div>;
}

export function MentionedCards({ cards }: { cards: TutorialCard[] }) {
  const [selected, select] = useState<TutorialCard>();
  if (!cards.length) return null;
  return <div className="mt-2 flex flex-wrap gap-1.5">
    {cards.map(card => <button type="button" key={card.slug} aria-haspopup="dialog" aria-label={`Inspect ${card.name}`}
      onClick={() => select(card)} className="flex min-h-12 min-w-0 flex-[1_1_7rem] items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 p-1 text-left text-xs font-semibold hover:bg-white/15 focus-visible:outline-2 sm:max-w-48">
      <span className="w-9 shrink-0"><Face card={card} /></span>
      <span className="min-w-0 [overflow-wrap:anywhere]">{card.name}</span>
    </button>)}
    {selected && <DialogSheet compact title={selected.name} onDismiss={() => select(undefined)}>
      <LargeCard card={selected} />
    </DialogSheet>}
  </div>;
}

export function DefinitionCards({ cards }: { cards: TutorialCard[] }) {
  const [index, select] = useState(0);
  if (!cards.length) return null;
  return <>
    {cards.length > 1 && <div className="mt-2 flex flex-wrap gap-2">
      {cards.map((card, i) => <button type="button" key={card.slug} aria-pressed={i === index}
        className="min-h-12 flex-1 rounded-lg border border-ctp-surface2 p-1 text-xs font-semibold aria-pressed:border-ctp-blue aria-pressed:bg-ctp-blue/10 focus-visible:outline-2" onClick={() => select(i)}>
        <span className="mx-auto block w-12"><Face card={card} /></span>{card.name}
      </button>)}
    </div>}
    <LargeCard card={cards[index]} />
  </>;
}
