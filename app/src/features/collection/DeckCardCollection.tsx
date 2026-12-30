import { Link } from "react-router-dom";
import { finishLabel, type Card, type CollectionEntry, type deckLocationSummary } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";

export default function DeckCardCollection({ name, card, line, entries, availabilityKnown, editing, onEdit, onResults, onDismiss }: {
  name: string;
  card?: Card;
  line?: ReturnType<typeof deckLocationSummary>["lines"][number];
  entries: CollectionEntry[];
  availabilityKnown: boolean;
  editing: boolean;
  onEdit?: () => void;
  onResults: () => void;
  onDismiss: () => void;
}) {
  const owned = entries.reduce((total, entry) => total + entry.ownedQuantity, 0);
  const proxies = entries.reduce((total, entry) => total + entry.proxyQuantity, 0);
  const locations = [
    line?.lent ? `${line.lent} loaned out` : "",
    line?.reserved ? `${line.reserved} reserved for trade` : "",
    line?.assignedHere ? `${line.assignedHere} assigned here` : "",
    line?.assignedElsewhere ? `${line.assignedElsewhere} assigned elsewhere` : "",
  ].filter(Boolean);
  return <DialogSheet title={`${name} collection`} bottomOnMobile onDismiss={onDismiss} footer={<div className="flex flex-wrap justify-between gap-2">
    <Button onClick={onResults}>View card results</Button>
    {onEdit && <Button variant="primary" onClick={onEdit}>Edit owned copies</Button>}
  </div>}>
    <div className="flex items-start gap-3">
      <div className="w-24 shrink-0 sm:w-32"><CardArtTile card={card} name={name} /></div>
      <div className="min-w-0 flex-1">
        <dl className="grid grid-cols-3 gap-1.5 text-sm">
          {([["Needed", line?.quantity], ["Owned", owned], ["Available", availabilityKnown && line?.resolved && !line.reconcile ? line.available : undefined]] as const).map(([label, count]) =>
            <div key={label} className="min-w-0 rounded-lg bg-ctp-mantle p-1.5 sm:p-2"><dt className="text-[10px] text-ctp-subtext1 sm:text-xs">{label}</dt><dd className="text-lg font-semibold tabular-nums">{count ?? <span aria-label={`${label} unverified`}>—</span>}</dd></div>)}
        </dl>
        {line && line.missing > 0 && <p className="mt-2 text-sm font-medium text-ctp-yellow">{line.missing} missing</p>}
        {proxies > 0 && <p className="mt-1 text-xs text-ctp-subtext1">{proxies} {proxies === 1 ? "proxy" : "proxies"}</p>}
        {editing && <p className="mt-1 text-xs text-ctp-subtext1">Collection draft</p>}
        {availabilityKnown && line?.reconcile && <p className="mt-1 text-xs text-ctp-yellow">Check recorded locations and quantities.</p>}
      </div>
    </div>
    {entries.length > 0 && <section className="mt-4" aria-label="Printings and finishes">
      <h3 className="text-sm font-semibold">Printings and finishes</h3>
      <ul className="mt-1 divide-y divide-ctp-surface1 text-sm">{entries.map(entry =>
        <li key={`${entry.editionUuid ?? ""}:${entry.finish ?? "unspecified"}`} className="flex flex-wrap justify-between gap-x-2 py-2">
          <span>{entry.editionUuid ? [entry.setPrefix ?? "Recorded printing", entry.collectorNumber && `#${entry.collectorNumber}`].filter(Boolean).join(" ") : "Unspecified printing"} · {finishLabel(entry.finish)}</span>
          <span className="tabular-nums text-ctp-subtext1">{entry.ownedQuantity} owned{entry.proxyQuantity > 0 && ` · ${entry.proxyQuantity} proxied`}</span>
        </li>)}</ul>
    </section>}
    {availabilityKnown && locations.length > 0 && <p className="mt-3 text-sm text-ctp-subtext1">{locations.join(" · ")}</p>}
    {line?.cardUuid && <Link to={`/card-locations?card=${encodeURIComponent(line.cardUuid)}`} className="inline-flex min-h-control items-center text-sm text-ctp-blue">Locations &amp; loans</Link>}
  </DialogSheet>;
}
