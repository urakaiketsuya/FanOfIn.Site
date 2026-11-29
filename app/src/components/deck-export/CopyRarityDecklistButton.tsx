import type { Card, OmnidexDecklist, OmnidexDecklistCardLine } from "@gatcg/shared";
import { buildRarityDecklistText } from "../../lib/decklistText";
import { useSyncProgress } from "../../lib/sync/SyncProvider";
import Button from "../ui/Button";
import { useToast } from "../ui/toast/ToastContext";

export default function CopyRarityDecklistButton({ decklist, cardsByName, extraSections }: {
  decklist: OmnidexDecklist;
  cardsByName: ReadonlyMap<string, Card>;
  extraSections?: { title: string; lines: OmnidexDecklistCardLine[] }[];
}) {
  const { notify } = useToast();
  const { phase } = useSyncProgress();
  const waitingForCatalog = (phase === "idle" || phase === "syncing") &&
    [decklist.main, decklist.material, decklist.sideboard, decklist.song ?? [], ...(extraSections?.map(section => section.lines) ?? [])]
      .some(lines => lines.some(line => !cardsByName.get(line.card)?.editions.length));

  async function copy() {
    try {
      await navigator.clipboard.writeText(buildRarityDecklistText(decklist, cardsByName, extraSections));
      notify({ message: "Decklist copied with rarity.", key: "copy-rarity" });
    } catch {
      notify({ tone: "error", message: "Could not copy the decklist with rarity.", key: "copy-rarity", action: { label: "Retry copy", onClick: copy } });
    }
  }

  return <Button variant="secondary" size="sm" disabled={waitingForCatalog} onClick={() => void copy()}>
    {waitingForCatalog ? "Loading card rarities…" : "Copy decklist with rarity"}
  </Button>;
}
