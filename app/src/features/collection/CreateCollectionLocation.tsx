import { useId, useRef, useState, type FormEvent } from "react";
import { COLLECTION_LOCATION_TYPES, type CollectionLocation } from "@gatcg/shared";
import DialogSheet from "../../components/ui/DialogSheet";
import Button from "../../components/ui/Button";

export const locationKindLabels = { deck: "Deck", box: "Box", binder: "Binder" };
const field = "mt-1 min-h-12 w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3";

export default function CreateCollectionLocation({ onCreate, onDismiss }: {
  onCreate: (location: CollectionLocation) => Promise<void>;
  onDismiss: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<CollectionLocation["kind"]>("box");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const previous = useRef<CollectionLocation | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    const normalized = name.normalize("NFKC").trim();
    const input = previous.current?.name === normalized && previous.current.kind === kind
      ? previous.current
      : { id: `storage:${crypto.randomUUID()}`, name: normalized, kind };
    previous.current = input;
    setBusy(true);
    setError("");
    try {
      await onCreate(input);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the location.");
      setBusy(false);
    }
  }

  return <DialogSheet title="Create location" dirty={Boolean(name.trim())} dismissible={!busy} onDismiss={onDismiss}
    footer={<Button form={formId} type="submit" variant="primary" disabled={busy || !name.trim()}>{busy ? "Creating…" : "Create location"}</Button>}>
    <form id={formId} onSubmit={submit} className="grid gap-3">
      <label className="text-sm">Location type<select disabled={busy} value={kind} onChange={event => setKind(event.target.value as CollectionLocation["kind"])} className={field}>
        {COLLECTION_LOCATION_TYPES.map(type => <option key={type} value={type}>{locationKindLabels[type]}</option>)}
      </select></label>
      <label className="text-sm">Name<input disabled={busy} required maxLength={60} value={name} onChange={event => setName(event.target.value)} className={field} /></label>
      {error && <p role="alert" className="text-sm text-ctp-red">{error}</p>}
    </form>
  </DialogSheet>;
}
