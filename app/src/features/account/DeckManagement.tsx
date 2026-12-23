import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Link } from "react-router-dom";
import { MAX_DECK_TAGS, type Card, type DeckVisibility, type SavedDeckDetail } from "@gatcg/shared";
import DisclosureChevron from "../../components/DisclosureChevron";
import Button from "../../components/ui/Button";
import { Select, TextInput } from "../../components/ui/FormControl";
import CopyDeckLink from "./CopyDeckLink";
import DeckPrimerEditor from "./DeckPrimerEditor";
import DeckSharePreview from "./DeckSharePreview";
import { DeckVersionHistory } from "./DeckVersionHistory";
import { tagLengthMessage, type DeckDetailsDraft } from "./deckMetadata";

const disclosure = "group rounded-xl border border-ctp-surface1 bg-ctp-mantle px-4";
const summary = "flex min-h-control cursor-pointer list-none items-center justify-between font-semibold text-ctp-text [&::-webkit-details-marker]:hidden";

interface Props {
  deck: SavedDeckDetail;
  catalog: ReadonlyMap<string, Card>;
  desktop: boolean;
  busy: boolean;
  section: "primer" | "history" | "manage";
  onDirtyChange: (dirty: boolean) => void;
  onSaveDetails: (draft: DeckDetailsDraft) => Promise<boolean>;
  onSavePrimer: (markdown: string) => Promise<boolean>;
  onPublish: (visibility: DeckVisibility) => void;
  onPreviewSaved: ComponentProps<typeof DeckSharePreview>["onSaved"];
  onRestore: (versionId: string) => Promise<boolean>;
}

function DeckMetadataEditor({ fields, busy, onChange, onSave }: {
  fields: DeckDetailsDraft;
  busy: boolean;
  onChange: (draft: DeckDetailsDraft) => void;
  onSave: () => void;
}) {
  return <form className="mt-3 space-y-2" onSubmit={event => { event.preventDefault(); onSave(); }}>
    <TextInput required maxLength={160} value={fields.title} aria-label="Deck title" className="w-full"
      onChange={event => onChange({ ...fields, title: event.target.value })} />
    <textarea rows={3} maxLength={2000} value={fields.description} placeholder="Describe this deck (optional)"
      aria-label="Deck description" onChange={event => onChange({ ...fields, description: event.target.value })}
      className="w-full rounded-md border border-ctp-surface1 bg-ctp-base px-3 py-2 text-sm" />
    <TextInput value={fields.tagsText} placeholder={`Tags separated by commas (up to ${MAX_DECK_TAGS})`}
      aria-label="Deck tags" aria-describedby="deck-tag-help" className="w-full"
      onChange={event => onChange({ ...fields, tagsText: event.target.value })} />
    <p id="deck-tag-help" className="text-xs text-ctp-subtext0">{tagLengthMessage} Examples: Control, Tournament, Budget.</p>
    <Button disabled={busy} type="submit">Save details</Button>
  </form>;
}

function DeckPublicationControls({ deck, catalog, busy, onPublish, onPreviewSaved }:
  Pick<Props, "deck" | "catalog" | "busy" | "onPublish" | "onPreviewSaved">) {
  return <div className="mt-4 border-t border-ctp-surface1 pt-4">
    <label className="text-sm text-ctp-subtext1" htmlFor="deck-visibility">Who can view this deck?</label>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Select id="deck-visibility" value={deck.visibility} disabled={busy}
        onChange={event => onPublish(event.target.value as DeckVisibility)}>
        <option value="private">Private</option>
        <option value="unlisted">Unlisted – link only</option>
        <option value="public">Public</option>
      </Select>
      {deck.publicSlug && deck.visibility !== "private" && <>
        <Link to={`/decks/${deck.publicSlug}`} className="inline-flex min-h-control items-center rounded border border-ctp-blue px-3 text-sm text-ctp-blue">
          View published deck
        </Link>
        <CopyDeckLink publicSlug={deck.publicSlug} />
        <DeckSharePreview deck={deck} catalog={catalog} onSaved={onPreviewSaved} />
      </>}
    </div>
    <p className="mt-2 text-xs text-ctp-subtext0">New decks are public by default. Once a deck is Public or Unlisted, its link always reflects your latest saved edits – set it to Private to take it down.</p>
  </div>;
}

export default function DeckManagement({ deck, busy, catalog, desktop, section, onDirtyChange, onSaveDetails, onSavePrimer, onPublish, onPreviewSaved, onRestore }: Props) {
  const historySummary = useRef<HTMLElement>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [draft, setDraft] = useState<DeckDetailsDraft>();
  const fields = draft ?? { title: deck.title, description: deck.description, tagsText: deck.tags.join(", ") };
  const [primer, setPrimer] = useState<string>();
  const markdown = primer ?? deck.primerMarkdown;

  // A newly issued public slug changes the route key. Defer that remount while a form is dirty.
  const dirty = fields.title !== deck.title || fields.description !== deck.description
    || fields.tagsText !== deck.tags.join(", ") || markdown !== deck.primerMarkdown;
  useEffect(() => { onDirtyChange(dirty); }, [dirty, onDirtyChange]);

  async function restore(versionId: string) {
    const trigger = document.activeElement;
    if (!await onRestore(versionId)) return;
    // A new revision remounts the history list and removes its restore button.
    if (document.activeElement === trigger || document.activeElement === document.body) historySummary.current?.focus();
  }

  async function saveDetails() {
    if (await onSaveDetails(fields)) setDraft(current => current === fields ? undefined : current);
  }

  async function savePrimer() {
    if (await onSavePrimer(markdown)) setPrimer(current => current === markdown ? undefined : current);
  }

  return <div className="space-y-3">
    <details className={disclosure} open={section === "manage"}>
      <summary className={summary}>Details and sharing<DisclosureChevron className="group-open:rotate-180" /></summary>
      <div className="pb-4">
        <p className="mt-1 text-xs text-ctp-subtext0">Updated {new Date(deck.updatedAt).toLocaleDateString()}</p>
        <DeckMetadataEditor fields={fields} busy={busy} onChange={setDraft} onSave={saveDetails} />
        <DeckPublicationControls deck={deck} busy={busy} catalog={catalog} onPublish={onPublish} onPreviewSaved={onPreviewSaved} />
      </div>
    </details>
    <details className={disclosure} open={section === "primer"}>
      <summary className={summary}>Primer<DisclosureChevron className="group-open:rotate-180" /></summary>
      <div className="pb-4">
        <DeckPrimerEditor decklist={deck.decklist} primerMarkdown={markdown} savedMarkdown={deck.primerMarkdown}
          setPrimerMarkdown={update => setPrimer(current => typeof update === "function" ? update(current ?? deck.primerMarkdown) : update)}
          busy={busy} onSave={savePrimer} />
      </div>
    </details>
    <details className={disclosure} open={section === "history"} onToggle={event => { if (event.currentTarget.open) setShowHistory(true); }}>
      <summary ref={historySummary} className={summary}>Version history<DisclosureChevron className="group-open:rotate-180" /></summary>
      {(showHistory || section === "history") && <div className="pb-4">
        <DeckVersionHistory comparisonCatalog={desktop ? catalog : undefined} key={`${deck.id}:${deck.revision}`}
          deck={deck} busy={busy} onRestore={restore} />
      </div>}
    </details>
  </div>;
}
