import { useEffect, useState } from "react";

import { DECK_GROUPS, DECK_SECTION_ORDER, DECK_SORTS, normalizeDeckSectionOrder, type DeckGrouping, type DeckSectionName, type DeckSorting } from "./decklistArrangement";

const STORAGE_KEY = "decklist-display-prefs-v1";

export type DeckDisplayMode = "visual" | "detailed";

export type VisualCardSize = "large" | "medium" | "compact" | "rows";

interface DecklistDisplayPrefs {
  displayMode: DeckDisplayMode | null;
  grouping: DeckGrouping;
  sorting: DeckSorting;
  sectionOrder: readonly DeckSectionName[];
  showPrices: boolean;
  tuningEvidence: boolean;
  metaGaps: boolean;
  diaoScore: boolean;
  deckWinRate: boolean;
  winRate: boolean;
  visualCardSize: VisualCardSize;
  /** Per-card fields under a card's image in Visual mode – same idea as the Guided Deck Builder's Customize panel, just for a plain finished decklist rather than a suggestion-model one. */
  visualCost: boolean;
  visualPrice: boolean;
  visualPriceTrend: boolean;
  visualTags: boolean;
  visualSimulator: boolean;
  /** The one Visual-mode field with a real fetch cost (~1MB community-inclusion dataset) – resolved Champion-scoped, same data DeckBuilderIndex.tsx already uses for its own Community usage badges. */
  visualCommunity: boolean;
}

const DEFAULTS: DecklistDisplayPrefs = {
  displayMode: null,
  grouping: "locationElement",
  sorting: "name",
  sectionOrder: DECK_SECTION_ORDER,
  showPrices: false,
  tuningEvidence: false,
  metaGaps: false,
  diaoScore: false,
  deckWinRate: true,
  winRate: false,
  visualCardSize: "large",
  visualCost: true,
  visualPrice: false,
  visualPriceTrend: false,
  visualTags: false,
  visualSimulator: false,
  visualCommunity: false,
};

function load(): DecklistDisplayPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<Omit<DecklistDisplayPrefs, "displayMode">> & { displayMode?: string; performanceFieldsMerged?: boolean };
    return {
      displayMode: parsed.displayMode === "compact" ? "visual" : parsed.displayMode === "visual" || parsed.displayMode === "detailed" ? parsed.displayMode : null,
      grouping: parsed.grouping && Object.hasOwn(DECK_GROUPS, parsed.grouping) ? parsed.grouping : DEFAULTS.grouping,
      sorting: parsed.sorting && Object.hasOwn(DECK_SORTS, parsed.sorting) ? parsed.sorting : DEFAULTS.sorting,
      sectionOrder: normalizeDeckSectionOrder(parsed.sectionOrder),
      showPrices: parsed.showPrices === true,
      tuningEvidence: parsed.tuningEvidence ?? DEFAULTS.tuningEvidence,
      metaGaps: parsed.metaGaps ?? DEFAULTS.metaGaps,
      diaoScore: parsed.diaoScore ?? DEFAULTS.diaoScore,
      deckWinRate: parsed.deckWinRate ?? DEFAULTS.deckWinRate,
      winRate: parsed.performanceFieldsMerged ? parsed.winRate ?? DEFAULTS.winRate : Boolean(parsed.winRate || parsed.visualSimulator),
      visualCardSize: parsed.visualCardSize ?? DEFAULTS.visualCardSize,
      visualCost: parsed.visualCost ?? DEFAULTS.visualCost,
      visualPrice: parsed.visualPrice ?? DEFAULTS.visualPrice,
      visualPriceTrend: parsed.visualPriceTrend ?? DEFAULTS.visualPriceTrend,
      visualTags: parsed.visualTags ?? DEFAULTS.visualTags,
      visualSimulator: parsed.visualSimulator ?? DEFAULTS.visualSimulator,
      visualCommunity: parsed.visualCommunity ?? DEFAULTS.visualCommunity,
    };
  } catch {
    return DEFAULTS;
  }
}

// Module-level cache + pub/sub, not React context: several independent components on the same
// page (DecklistView's own sections, plus DeckDecaySignals's caller reading the same pref) all
// need to react instantly to one change without a provider wrapping every decklist-rendering page.
let cached: DecklistDisplayPrefs | null = null;
const listeners = new Set<(prefs: DecklistDisplayPrefs) => void>();

function getPrefs(): DecklistDisplayPrefs {
  if (!cached) cached = load();
  return cached;
}

function setPrefs(next: DecklistDisplayPrefs) {
  cached = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, performanceFieldsMerged: true }));
  } catch {
    /* private mode / quota exceeded – preference just won't persist */
  }
  listeners.forEach((listener) => listener(next));
}

/** Per-browser (not per-account) preferences for the optional sections on decklist pages –
 * evidence panels (DeckTuningEvidence, DeckDecaySignals) plus the DIAO score and per-sighting win
 * rate sections in DecklistView. Decklist preferences are shared by the page controls and Settings. Several are
 * real computational or fetch costs (useChampionCardImpact / useDeckBuilderPopulation / the deck
 * popularity index), so callers should skip rendering those components entirely when the relevant
 * flag is off rather than rendering and hiding them. */
export function useDecklistDisplayPrefs() {
  const [prefs, setLocalPrefs] = useState(getPrefs);

  useEffect(() => {
    const listener = (next: DecklistDisplayPrefs) => setLocalPrefs(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    ...prefs,
    setGrouping: (value: DeckGrouping) => setPrefs({ ...getPrefs(), grouping: value }),
    setSectionOrder: (value: readonly DeckSectionName[]) => setPrefs({ ...getPrefs(), sectionOrder: normalizeDeckSectionOrder(value) }),
    setSorting: (value: DeckSorting) => setPrefs({ ...getPrefs(), sorting: value }),
    setDisplayMode: (value: DeckDisplayMode) => setPrefs({ ...getPrefs(), displayMode: value }),
    setShowPrices: (value: boolean) => setPrefs({ ...getPrefs(), showPrices: value }),
    setTuningEvidence: (value: boolean) => setPrefs({ ...getPrefs(), tuningEvidence: value }),
    setMetaGaps: (value: boolean) => setPrefs({ ...getPrefs(), metaGaps: value }),
    setDiaoScore: (value: boolean) => setPrefs({ ...getPrefs(), diaoScore: value }),
    setDeckWinRate: (value: boolean) => setPrefs({ ...getPrefs(), deckWinRate: value }),
    setWinRate: (value: boolean) => setPrefs({ ...getPrefs(), winRate: value }),
    setVisualCardSize: (value: VisualCardSize) => setPrefs({ ...getPrefs(), visualCardSize: value }),
    setVisualCost: (value: boolean) => setPrefs({ ...getPrefs(), visualCost: value }),
    setVisualPrice: (value: boolean) => setPrefs({ ...getPrefs(), visualPrice: value }),
    setVisualPriceTrend: (value: boolean) => setPrefs({ ...getPrefs(), visualPriceTrend: value }),
    setVisualTags: (value: boolean) => setPrefs({ ...getPrefs(), visualTags: value }),
    setVisualSimulator: (value: boolean) => setPrefs({ ...getPrefs(), visualSimulator: value }),
    setVisualCommunity: (value: boolean) => setPrefs({ ...getPrefs(), visualCommunity: value }),
  };
}
