import { deckPreviewUrl } from "../../lib/deckShareUrl";
import { useState } from "react";
import { resolveSignatures, type Card, type SavedDeckDetail, type SignatureSlots } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import CopyDeckLink from "./CopyDeckLink";

type Props = {
  deck: SavedDeckDetail;
  catalog: ReadonlyMap<string, Card>;
  onSaved: (overrides: SignatureSlots, updatedAt: string, revision: number, previousRevision: number) => void;
};

export default function DeckSharePreview(props: Props) {
  const [open, setOpen] = useState(false);
  const { deck } = props;
  if (!deck.publicSlug || deck.visibility === "private" || !deck.signatureOptions) return null;
  return <>
    <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>Share preview</Button>
    {open && <PreviewEditor key={deck.id} {...props} slug={deck.publicSlug} close={() => setOpen(false)} />}
  </>;
}

function PreviewEditor({ deck: ownerDeck, catalog, onSaved, slug, close }: Props & { slug: string; close: () => void }) {
  const [snapshot, setSnapshot] = useState(ownerDeck);
  const deck = snapshot.revision >= ownerDeck.revision ? snapshot : ownerDeck;
  const ranked = deck.signatureOptions ?? [];
  const saved = deck.signatureOverrides ?? [null, null];
  const [pins, setPins] = useState<SignatureSlots>(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [retry, setRetry] = useState(0);
  const [image, setImage] = useState<"loading" | "ready" | "error">("loading");
  const dirty = pins.some((name, i) => name !== saved[i]);
  const selected = resolveSignatures(ranked, pins);
  const options = [...ranked].sort((a, b) => a.localeCompare(b));
  async function save() {
    setBusy(true);
    setError("");
    try {
      const result = await accountApi.saveDeckSignatures(deck.id, pins, deck.revision);
      setImage("loading");
      setSnapshot({ ...deck, signatureOverrides: result.overrides, updatedAt: result.updatedAt, revision: result.revision });
      onSaved(result.overrides, result.updatedAt, result.revision, deck.revision);
    } catch (reason) {
      setConflict(reason instanceof AccountApiError && reason.status === 409);
      setError(reason instanceof Error ? reason.message : "Could not save signature cards.");
    } finally { setBusy(false); }
  }
  async function reload() {
    setBusy(true);
    try {
      const { deck: fresh } = await accountApi.deck(deck.id);
      const candidates = new Set(fresh.signatureOptions ?? []);
      setPins(([first, second]) => [first && candidates.has(first) ? first : null, second && candidates.has(second) ? second : null]);
      if (fresh.publicSlug !== slug || fresh.visibility === "private") {
        close();
        return;
      }
      setSnapshot(fresh);
      if (fresh.updatedAt !== deck.updatedAt) setImage("loading");
      setConflict(false);
      setError("");
    } catch {
      setError("Could not reload the saved deck. Try again.");
    } finally { setBusy(false); }
  }
  return <DialogSheet title="Share preview" bottomOnMobile dirty={dirty} dismissible={!busy} onDismiss={close}
    footer={<div className="flex flex-wrap justify-end gap-2">
      {dirty ? <>
        <Button disabled={busy} onClick={() => { setPins(saved); setError(""); }}>Reset changes</Button>
        {conflict
          ? <Button variant="primary" disabled={busy} onClick={() => void reload()}>Reload saved deck</Button>
          : <Button variant="primary" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save preview"}</Button>}
      </> : <CopyDeckLink publicSlug={slug} />}
    </div>}>
    {image === "loading" && <p role="status">Loading saved preview…</p>}
    {image === "error" ? <div role="alert">Preview unavailable. <Button onClick={() => { setRetry(retry + 1); setImage("loading"); }}>Retry</Button></div>
      : <img key={`${deck.updatedAt}:${retry}`} className="aspect-[1200/630] w-full rounded-xl" alt={`Saved share preview for ${deck.title}`}
        src={`${deckPreviewUrl(slug, deck.updatedAt)}&retry=${retry}`}
        onLoad={() => setImage("ready")} onError={() => setImage("error")} />}
    <h3 className="mt-4 font-semibold">Signature cards</h3>
    {!options.length && <p className="text-sm">Add cards to the main deck to feature them here.</p>}
    {options.length > 0 && ([0, 1] as const).map(i => {
      const name = selected[i];
      const edition = deck.decklist.main.find(line => line.card === name)?.printings?.find(print => print.quantity > 0);
      return <div key={i} className="mt-3 grid grid-cols-[4rem_minmax(0,1fr)] items-center gap-3">
        <div>{name && <CardArtTile name={name} card={catalog.get(name)} editionUuid={edition?.editionUuid} />}</div>
        <label className="min-w-0 text-sm">
          <span className="block break-words font-semibold">{name ?? `Signature card ${i + 1}`}</span>
          <select value={pins[i] ?? ""} aria-label={`Signature card ${i + 1}`} disabled={busy}
            className="mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-2 focus-visible:outline-2 focus-visible:outline-ctp-blue"
            onChange={event => {
              const next: SignatureSlots = [...pins];
              next[i] = event.target.value || null;
              setPins(next);
              setError("");
            }}>
            <option value="">Automatic</option>
            {options.map(option => <option key={option} disabled={option === pins[1 - i]} value={option}>{option}</option>)}
          </select>
        </label>
      </div>;
    })}
    {pins.some(Boolean) && <Button className="mt-2" disabled={busy} onClick={() => { setPins([null, null]); setError(""); }}>Use automatic picks</Button>}
    {dirty && <p role="status" className="mt-2 text-sm">Save to update the image above.</p>}
    {error && <p role="alert" className="text-ctp-red">{error}</p>}
  </DialogSheet>;
}
