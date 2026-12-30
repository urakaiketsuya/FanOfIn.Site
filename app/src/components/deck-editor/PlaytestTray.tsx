import type { Card } from "@gatcg/shared";
import { EDITOR_SECTIONS, previewTray, type EditableDeck, type TrayChange } from "../../lib/deckEditing";
import Button from "../ui/Button";
import DialogSheet from "../ui/DialogSheet";
import { Select } from "../ui/FormControl";
import CardResult from "../CardResult";
import QuantityControl from "./QuantityControl";

export default function PlaytestTray({ deck, catalog, tray, onStage, onApply, onDismiss, onSearch, busy }: {
  deck: EditableDeck; catalog: ReadonlyMap<string, Card>; tray: TrayChange[];
  onStage: (change: TrayChange) => void; onApply: (deck: EditableDeck) => void;
  onDismiss: () => void; onSearch: () => void; busy: boolean;
}) {
  const preview = previewTray(deck, tray, catalog);
  const cuts = EDITOR_SECTIONS.flatMap(({ key, title }) => (deck[key] ?? []).map(line =>
    ({ name: line.card, section: key, label: title, count: line.quantity })));
  const totals = EDITOR_SECTIONS.flatMap(({ key, title }) => {
    const changes = tray.filter(item => item.section === key);
    if (!changes.length) return [];
    const count = (deck[key] ?? []).reduce((sum, line) => sum + line.quantity, 0);
    return [`${title} ${count} → ${count + changes.reduce((sum, item) => sum + item.delta, 0)}`];
  });
  return <DialogSheet title="Playtesting tray" onDismiss={onDismiss} footer={<div className="grid gap-2">
    {preview.error && <p role="alert" className="text-sm text-ctp-red">{preview.error}</p>}
    <div className="flex items-center justify-between gap-3">
      <span role="status" className="text-sm tabular-nums">{totals.join(" · ") || "No changes staged"}</span>
      <Button variant="primary" className="shrink-0" disabled={busy || !tray.length || !preview.deck}
        onClick={() => preview.deck && onApply(preview.deck)}>Apply to draft</Button>
    </div>
  </div>}>
    <div className="grid grid-cols-2 gap-4">
      {[1, -1].map(sign => {
        const items = tray.filter(item => item.delta * sign > 0);
        const title = sign > 0 ? "Additions" : "Cuts";
        return <section key={title} className="grid min-w-0 content-start gap-3 [&_.card-art-action]:mx-auto [&_.card-art-action]:max-w-40">
          <h3 className="font-semibold">{title} · {items.reduce((sum, item) => sum + Math.abs(item.delta), 0)}</h3>
          {sign > 0 ? <Button onClick={onSearch}>Find cards</Button> :
            <Select aria-label="Stage a cut" value="" disabled={!cuts.length} onChange={event => {
              const item = cuts[Number(event.target.value)];
              if (item) onStage({ section: item.section, name: item.name, delta: -1 });
            }}>
              <option value="" disabled>{cuts.length ? "Choose a cut…" : "No cards to cut"}</option>
              {cuts.map((item, index) => <option key={index} value={index}>{item.label} · {item.name}{item.section !== "material" && ` × ${item.count}`}</option>)}
            </Select>}
          {!items.length && <p className="text-sm text-ctp-subtext1">{sign > 0 ? "Choose + Tray on a search result." : "Choose a card here or use its Actions menu."}</p>}
          {items.map(item => {
            const { name, section, delta } = item;
            const line = deck[section]?.find(row => row.card === name);
            const count = line?.quantity ?? 0;
            const label = EDITOR_SECTIONS.find(row => row.key === section)?.title;
            return <CardResult key={section + name} card={catalog.get(name)} name={name} newTab
              editionUuid={sign < 0 ? line?.printings?.[0]?.editionUuid : undefined}>
              <p className="mb-2 text-sm tabular-nums">{section === "material" ? label : <>{label} · {count} → {count + delta < 0 ? "Too many cuts" : count + delta}</>}</p>
              {section !== "material" && <QuantityControl name={`staged ${sign > 0 ? "addition" : "cut"} of ${name} in ${label}`}
                min={0} quantity={Math.abs(delta)} onChange={quantity => onStage({ ...item, delta: sign * quantity - delta })} />}
              <Button variant="ghost" size="sm" className="mt-1 w-full" aria-label={`Unstage ${name} in ${label}`}
                onClick={() => onStage({ ...item, delta: -delta })}>Unstage</Button>
            </CardResult>;
          })}
        </section>;
      })}
    </div>
  </DialogSheet>;
}
