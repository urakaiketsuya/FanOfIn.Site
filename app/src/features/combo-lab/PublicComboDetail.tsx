import { CALCULATORS_ENABLED } from "../../lib/archivedCalculators";
import { useEffect, useState } from "react";
import type { PublicCombo } from "@gatcg/shared";
import { Link, useParams } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import { useCardsByNames } from "../events/useCardsByNames";
import PageLayout from "../../components/layout/PageLayout";
import PageHeader from "../../components/ui/PageHeader";
import Button from "../../components/ui/Button";
import Panel from "../../components/ui/Panel";
import { InlineState } from "../../components/ui/ContentState";
import { accountApi } from "../../lib/accountApi";
import { useDocumentTitle } from "../../lib/useDocumentTitle";

export default function PublicComboDetail() {
  const { publicSlug = "" } = useParams<{ publicSlug: string }>();
  const [combo, setCombo] = useState<PublicCombo | null>();
  const [notice, setNotice] = useState<string | null>(null);
  const cardNames = [...new Set(combo?.definition.requirements.flatMap(requirement => requirement.kind === "cards" ? requirement.cards : []) ?? [])];
  const cards = useCardsByNames(cardNames);
  useDocumentTitle(combo?.name ?? "Shared Combo", "View and test a shared combo recipe.");
  useEffect(() => { let active = true; void accountApi.publicCombo(publicSlug).then(({ combo: next }) => { if (active) setCombo(next); }).catch(() => { if (active) setCombo(null); }); return () => { active = false; }; }, [publicSlug]);
  if (combo === undefined) return <PageLayout><InlineState className="mt-10">Loading combo…</InlineState></PageLayout>;
  if (combo === null) return <PageLayout><InlineState tone="danger" className="mt-10">This combo is unavailable.</InlineState></PageLayout>;
  const params = new URLSearchParams({ recipe: JSON.stringify(combo.definition.requirements), label: combo.name, tab: "calculations" });
  return <PageLayout width="standard" data-component="PublicComboDetail">
    <PageHeader
      title={combo.name}
      description={`By ${combo.owner.displayName} · ${combo.saveCount} ${combo.saveCount === 1 ? "save" : "saves"}`}
      actions={<Link to="/deck-analysis" className="text-sm text-ctp-blue">Deck report</Link>}
    />
    <Panel className="space-y-4">
      {combo.definition.damage > 0 && <p className="text-2xl font-bold text-ctp-text">{combo.definition.damage} damage</p>}
      {cardNames.length > 0 && <ul aria-label="Combo cards" className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-3">
        {cardNames.map(name => {
          const card = cards.get(name);
          const tile = <><CardArtTile card={card} name={name} /><span className="block break-words py-1 text-sm">{name}</span></>;
          return <li key={name} className="min-w-0">{card ? <Link to={`/cards/${card.slug}`} className="block rounded text-ctp-blue focus-visible:outline-2">{tile}</Link> : tile}</li>;
        })}
      </ul>}
      {combo.description && <p className="break-words text-sm text-ctp-subtext1">{combo.description}</p>}
      <ul className="space-y-2">
        {combo.definition.requirements.map((requirement, index) => (
          <li key={`${requirement.kind}-${index}`} className="break-words rounded-lg border border-ctp-surface1 p-3 text-sm">
            <span className="font-semibold text-ctp-text">{index > 0 ? "AND " : ""}{requirement.required} of </span>
            {requirement.kind === "cards" ? requirement.cards.join(" or ") : `${requirement.kind}: ${requirement.value}`}
            {requirement.avoid && <div className="mt-2 text-ctp-red"><span className="font-semibold">Avoid: </span>{requirement.avoid.kind === "cards" ? requirement.avoid.cards.join(" or ") : `${requirement.avoid.kind}: ${requirement.avoid.value}`} · max {requirement.avoid.maximum}</div>}
            {requirement.byTurn != null && <span className="mt-2 block text-ctp-mauve">by turn {requirement.byTurn}</span>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        {CALCULATORS_ENABLED && <Link to={`/combo-lab?${params.toString()}`} className="inline-flex min-h-control items-center rounded-lg bg-ctp-blue px-3 text-sm font-semibold text-ctp-base">Test with my deck</Link>}
        <Button variant={CALCULATORS_ENABLED ? "secondary" : "primary"} onClick={() => void accountApi.bookmarkCombo(combo.publicSlug, true).then(() => setNotice("Saved to your combo library."), () => setNotice("Sign in from My Decks to save this combo."))}>Save combo</Button>
        {combo.exampleDeckSlug && <Link to={`/decks/${combo.exampleDeckSlug}`} className="inline-flex min-h-control items-center text-sm text-ctp-blue">View example deck</Link>}
      </div>
      {notice && <InlineState>{notice}</InlineState>}
    </Panel>
  </PageLayout>;
}
