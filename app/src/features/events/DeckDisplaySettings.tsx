import CardLayoutControls, { type CardLayout } from "../../components/CardLayoutControls";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { DECK_GROUPS, DECK_SECTION_ORDER, DECK_SORTS, type DeckGrouping, type DeckSorting } from "../../lib/decklistArrangement";
import type { useDecklistDisplayPrefs, VisualCardSize } from "../../lib/decklistDisplayPrefs";

type Preferences = ReturnType<typeof useDecklistDisplayPrefs>;
const sectionLabels = { Main: "Main deck", Material: "Material deck", Sideboard: "Sideboard", Song: "Song deck", Tokens: "Tokens" };
const selectClass = "mt-1 min-h-control w-full rounded-lg border border-ctp-surface1 bg-ctp-base px-3 text-sm";
const headingClass = "mb-2 text-sm font-semibold text-ctp-text";

export default function DeckDisplaySettings({ prefs, layout, onLayoutChange, onDismiss, onOverview, priceSorting, canShowDeckWinRate, canShowWinRates, canShowTuning, canShowMetaGaps }: {
  prefs: Preferences;
  layout: CardLayout;
  onLayoutChange: (layout: CardLayout) => void;
  onDismiss: () => void;
  onOverview?: () => void;
  priceSorting: boolean;
  canShowDeckWinRate: boolean;
  canShowWinRates: boolean;
  canShowTuning: boolean;
  canShowMetaGaps: boolean;
}) {
  const locationGrouping = prefs.grouping === "location" || prefs.grouping === "locationElement";
  const showPrices = priceSorting || prefs.showPrices;
  const toggles = [
    ...(canShowDeckWinRate ? [{ label: "Deck win rate", checked: prefs.deckWinRate, change: prefs.setDeckWinRate }] : []),
    ...(canShowWinRates ? [{ label: "Card impact and estimated win rate", checked: prefs.winRate, change: prefs.setWinRate }] : []),
    { label: priceSorting ? "Price (shown while sorting by price)" : "Price", checked: showPrices, disabled: priceSorting, change: prefs.setShowPrices },
    ...(layout !== "List" ? [
      { label: "Cost", checked: prefs.visualCost, change: prefs.setVisualCost },
      ...(showPrices ? [{ label: "Price trend", checked: prefs.visualPriceTrend, change: prefs.setVisualPriceTrend }] : []),
      { label: "Community usage", checked: prefs.visualCommunity, change: prefs.setVisualCommunity },
    ] : []),
    ...(canShowTuning ? [{ label: "Tuning suggestions", checked: prefs.tuningEvidence, change: prefs.setTuningEvidence }] : []),
    ...(canShowMetaGaps ? [{ label: "Meta gap trends", checked: prefs.metaGaps, change: prefs.setMetaGaps }] : []),
  ];

  function move(index: number, offset: number) {
    const next = [...prefs.sectionOrder];
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    prefs.setSectionOrder(next);
    if (!locationGrouping) prefs.setGrouping("locationElement");
  }

  return <DialogSheet title="Customize deck display" bottomOnMobile onDismiss={onDismiss}
    footer={<div className="flex flex-wrap justify-between gap-2">
      {onOverview && <Button onClick={onOverview}>Deck overview</Button>}
      <Button variant="primary" className="ml-auto" onClick={onDismiss}>Done</Button>
    </div>}>
    <div className="space-y-5">
      <section aria-labelledby="display-section-order">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 id="display-section-order" className="text-sm font-semibold">Section order</h3>
          <Button size="sm" disabled={prefs.sectionOrder.every((section, index) => section === DECK_SECTION_ORDER[index])}
            onClick={() => prefs.setSectionOrder(DECK_SECTION_ORDER)}>Reset order</Button>
        </div>
        {!locationGrouping && <p className="mt-1 text-xs text-ctp-subtext1">Moving a section switches grouping to Default.</p>}
        <ol aria-label="Deck section order" className="mt-2 divide-y divide-ctp-surface1 rounded-lg border border-ctp-surface1">
          {prefs.sectionOrder.map((section, index) => <li key={section} className="flex min-w-0 items-center gap-2 px-2 py-1">
            <span className="min-w-0 flex-1 text-sm">{sectionLabels[section]}</span>
            <Button size="sm" aria-label={`Move ${sectionLabels[section]} up`} aria-disabled={index === 0}
              className="aria-disabled:opacity-40" onClick={() => { if (index > 0) move(index, -1); }}>↑</Button>
            <Button size="sm" aria-label={`Move ${sectionLabels[section]} down`} aria-disabled={index === prefs.sectionOrder.length - 1}
              className="aria-disabled:opacity-40" onClick={() => { if (index < prefs.sectionOrder.length - 1) move(index, 1); }}>↓</Button>
          </li>)}
        </ol>
      </section>
      <section aria-label="Layout and sorting">
        <h3 className={headingClass}>Layout and sorting</h3>
        <CardLayoutControls value={layout} onChange={onLayoutChange} />
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <label className="block text-xs text-ctp-subtext1">Group by<select className={selectClass} value={prefs.grouping} onChange={event => prefs.setGrouping(event.target.value as DeckGrouping)}>{Object.entries(DECK_GROUPS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label className="block text-xs text-ctp-subtext1">Sort cards<select className={selectClass} value={prefs.sorting} onChange={event => prefs.setSorting(event.target.value as DeckSorting)}>{Object.entries(DECK_SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          {layout === "Grid" && <label className="block text-xs text-ctp-subtext1">Grid size<select className={selectClass} value={prefs.visualCardSize} onChange={event => prefs.setVisualCardSize(event.target.value as VisualCardSize)}><option value="large">Large</option><option value="medium">Medium</option><option value="compact">Compact</option></select></label>}
        </div>
      </section>
      <fieldset>
        <legend className={headingClass}>Show on decklists</legend>
        <div className="grid gap-x-3 sm:grid-cols-2">
          {toggles.map(({ label, checked, change, disabled }) => <label key={label} className="flex min-h-control items-center gap-2 text-sm text-ctp-subtext1">
            <input type="checkbox" checked={checked} disabled={disabled} onChange={event => change(event.target.checked)} />{label}
          </label>)}
        </div>
      </fieldset>
    </div>
  </DialogSheet>;
}
