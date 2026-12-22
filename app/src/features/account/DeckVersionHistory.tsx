import DisclosureChevron from "../../components/DisclosureChevron";
import * as React from "react";
import CardResult from "../../components/CardResult";
import { deckDraftChanges } from "./deckDraftChanges";
import type { Card, OmnidexDecklist, SavedDeckVersion, SavedDeckDetail } from "@gatcg/shared";

const UserDecklistPanel = React.lazy(() => import("./UserDecklistPanel"));

// Version summaries must not mount deck previews: every preview has catalog subscriptions.
// Only one version is mounted at a time, without the live-deck recommendation analysis.
export function DeckVersionHistory({ deck, busy, onRestore, comparisonCatalog }: { comparisonCatalog?: ReadonlyMap<string, Card>; deck: SavedDeckDetail; busy: boolean; onRestore: (versionId: string) => void }) {
  const [expandedVersionId, setExpandedVersionId] = React.useState<string | null>(null);

  const [extra, setExtra] = React.useState<SavedDeckVersion[]>([]);
  const [loaded, setLoaded] = React.useState<Record<string, SavedDeckVersion>>({});
  const [nextBefore, setNextBefore] = React.useState(deck.nextVersionBefore);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState("");
  React.useEffect(() => { setExtra([]); setLoaded({}); setNextBefore(deck.nextVersionBefore); }, [deck]);
  const versions = [...deck.versions, ...extra];
  const selected = versions.find(version => version.id === expandedVersionId);
  React.useEffect(() => {
    if (!selected || selected.decklist || loaded[selected.id]) return;
    let active = true;
    setError("");
    void import("../../lib/accountApi").then(({ accountApi }) => accountApi.deckVersion(deck.id, selected.id)).then(({ version }) => {
      if (active) setLoaded(current => ({ ...current, [version.id]: version }));
    }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Could not load version"); });
    return () => { active = false; };
  }, [selected, loaded, deck.id]);
  async function loadMore() {
    if (nextBefore == null) return;
    setLoading(true); setError("");
    try {
      const { accountApi } = await import("../../lib/accountApi");
      const page = await accountApi.deckHistory(deck.id, nextBefore);
      setExtra(current => [...current, ...page.versions]); setNextBefore(page.nextBefore);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load history"); }
    finally { setLoading(false); }
  }

  return <section className="mt-5 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-4" aria-label="Version history">
    <h2 className="font-semibold">Version history ({deck.versionCount ?? deck.versions.length})</h2>
    <div className="mt-3 space-y-2">{versions.length === 0 && <p className="text-sm text-ctp-subtext0">No saved versions yet.</p>}{versions.map((summary) => {
      const version = loaded[summary.id] ?? summary;
      const expanded = expandedVersionId === version.id;
      return <div key={version.id} className="rounded-lg border border-ctp-surface1 p-3">
        <button type="button" aria-expanded={expanded} onClick={() => setExpandedVersionId(expanded ? null : version.id)} className="min-h-12 w-full text-left text-sm focus-visible:outline-2 focus-visible:outline-ctp-blue">
          <span className="font-medium">Version {version.versionNumber}</span><span className="ml-2 text-ctp-subtext1">{new Date(version.createdAt).toLocaleString()} · {version.changeNote || "Deck updated"}</span>{version.id === deck.currentVersionId && <span className="ml-2 text-ctp-green">Current</span>}
          <DisclosureChevron className={`ml-2 ${expanded ? "rotate-180" : ""}`} />
        </button>
        {expanded && <>
          {comparisonCatalog && version.decklist && version.id !== deck.currentVersionId &&
            <VersionChanges previous={version.decklist} number={version.versionNumber} current={deck.decklist} catalog={comparisonCatalog} />}
          <React.Suspense fallback={<p className="py-3 text-sm text-ctp-subtext0">Loading version…</p>}>
            {version.decklist ? <UserDecklistPanel decklist={version.decklist} format={version.format} showAnalysis={false} /> : <p role="status">{error ? "Close and reopen this version to retry." : "Loading version…"}</p>}
          </React.Suspense>
          {version.id !== deck.currentVersionId && <button disabled={busy} type="button" onClick={() => onRestore(version.id)} className="mt-2 min-h-12 rounded border border-ctp-blue px-3 text-xs text-ctp-blue disabled:opacity-50">Restore as new version</button>}
        </>}
      </div>;
    })}
      {error && <p role="alert" className="text-sm text-ctp-red">{error}</p>}
      {nextBefore != null && <button type="button" disabled={loading} onClick={() => void loadMore()} className="min-h-12 rounded border border-ctp-surface2 px-3">{loading ? "Loading…" : "Load older versions"}</button>}
    </div>
  </section>;
}

function VersionChanges({ previous, number, current, catalog }: {
  previous: OmnidexDecklist;
  number: number;
  current: OmnidexDecklist;
  catalog: ReadonlyMap<string, Card>;
}) {
  const changes = deckDraftChanges({ ...previous, maybeboard: [] }, { ...current, maybeboard: [] });
  const added = changes.reduce((sum, { from, to }) => sum + Math.max(0, to - from), 0);
  const cut = changes.reduce((sum, { from, to }) => sum + Math.max(0, from - to), 0);
  return <section aria-label="Card changes" className="mb-4 rounded-xl bg-ctp-base p-3">
    <h3 className="flex flex-wrap items-center gap-3 text-sm font-semibold">
      Version {number} → Current save
      {added > 0 && <span className="text-ctp-green">{added} added</span>}
      {cut > 0 && <span className="text-ctp-red">{cut} cut</span>}
    </h3>
    {changes.length === 0 ? <p className="mt-1 text-sm text-ctp-subtext1">Same card quantities and printings.</p> :
      <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2">
        {changes.map(({ section, title, name, from, to, printingChanged }) =>
          <CardResult key={section + name} card={catalog.get(name)} name={name} newTab>
            <p className="flex flex-wrap justify-between gap-1 text-xs">
              {title}
              <strong className={to > from ? "text-ctp-green" : to < from ? "text-ctp-red" : ""}>{from} → {to}</strong>
            </p>
            {printingChanged && <p className="text-xs text-ctp-subtext1">Printing changed</p>}
          </CardResult>)}
      </div>}
  </section>;
}
