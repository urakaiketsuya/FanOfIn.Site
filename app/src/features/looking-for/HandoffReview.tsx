import { finishLabel, type Card, type TradeLine } from "@gatcg/shared";
import CardResult from "../../components/CardResult";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";

export default function HandoffReview({ action, partner, sender, lines, cards, busy, error, onDismiss, onConfirm }: {
  action: "exchange" | "cancel";
  partner: string;
  sender: boolean;
  lines: TradeLine[];
  cards: Card[];
  busy: boolean;
  error: string | null;
  onDismiss: () => void;
  onConfirm: () => void;
}) {
  const cancel = action === "cancel";
  return <DialogSheet title={cancel ? "Cancel this trade?" : "In-person exchange"} onDismiss={onDismiss} dismissible={!busy}
    footer={<>
      {error && <p role="alert" className="text-sm">{error}</p>}
      <Button variant={cancel ? "danger" : "primary"} disabled={busy} onClick={onConfirm}>
        {busy ? "Saving…" : cancel ? "Cancel and release cards" : "Confirm exchange"}
      </Button>
    </>}>
    <p className="mb-3 font-semibold [overflow-wrap:anywhere]">Trade with {partner}</p>
    <div className="grid gap-3 sm:grid-cols-3">
      {lines.map(line => <CardResult key={line.binderItemId} name={line.cardName}
        card={cards.find(card => card.uuid === line.cardUuid)} editionUuid={line.editionUuid ?? undefined} compactOnMobile newTab>
        <p className="text-sm font-semibold">{(line.direction === "sender_gives") === sender ? "You give" : "You receive"} × {line.quantity}</p>
        <p className="text-sm text-ctp-subtext1">{[line.setPrefix, line.collectorNumber, finishLabel(line.finish)].filter(Boolean).join(" · ")}</p>
      </CardResult>)}
    </div>
    <p className="mt-4 text-sm">{cancel
      ? "Cancelling releases these cards without changing ownership. If you already exchanged cards, report a problem instead."
      : "Confirm only after exchanging these cards. Both collections update when both traders confirm."}</p>
  </DialogSheet>;
}
