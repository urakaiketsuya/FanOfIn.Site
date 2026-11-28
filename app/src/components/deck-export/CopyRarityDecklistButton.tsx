import type { Card, OmnidexDecklist, OmnidexDecklistCardLine } from "@gatcg/shared";
import { buildRarityDecklistText } from "../../lib/decklistText";
import Button from "../ui/Button";
import { useToast } from "../ui/toast/ToastContext";

export default function CopyRarityDecklistButton({ decklist, cardsByName, extraSections }: {
  decklist: OmnidexDecklist;
  cardsByName: ReadonlyMap<string, Card>;
  extraSections?: { title: string; lines: OmnidexDecklistCardLine[] }[];
}) {
  const { notify } = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(buildRarityDecklistText(decklist, cardsByName, extraSections));
      notify({ message: "Decklist copied with rarity.", key: "copy-rarity" });
    } catch {
      notify({ tone: "error", message: "Could not copy the decklist with rarity.", key: "copy-rarity", action: { label: "Retry copy", onClick: copy } });
    }
  }

  return <Button variant="secondary" size="sm" onClick={() => void copy()}>Copy decklist with rarity</Button>;
}
