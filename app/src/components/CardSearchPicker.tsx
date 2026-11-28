import CardRarityControls from "./filters/CardRarityControls";
import { DEFAULT_RARITY_CONTROLS } from "../features/cards/rarities";
import { useCardCatalog } from "../features/cards/useCardCatalog";
import CardQueryInput from "./CardQueryInput";
import { searchCardPool } from "../features/cards/filters";
import { useMemo, useState } from "react";

interface CardSearchPickerProps {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  onSelect: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  maxResults?: number;
  className?: string;
}

/** Shared type-ahead card selector. Selection is immediate so mobile users do not
 * need to choose a result and then find a second confirmation control. */
export default function CardSearchPicker({
  options,
  value,
  onChange,
  onSelect,
  placeholder = "Search cards…",
  ariaLabel = "Search cards",
  maxResults = 8,
  className = "",
}: CardSearchPickerProps) {
  const [rarityControls, setRarityControls] = useState(DEFAULT_RARITY_CONTROLS);
  const [showResults, setShowResults] = useState(true);
  const catalog = useCardCatalog();
  const results = useMemo(() => {
    const query = value.trim().toLowerCase();
    if (!showResults || (!query && !rarityControls.rarity && !rarityControls.sort)) return [];
    const exact = options.includes(value) && searchCardPool([{ name: value }], catalog, "", rarityControls).length > 0;
    if (exact) return [value];
    const matches = searchCardPool(options.map(name => ({ name })), catalog, value, rarityControls);
    return matches.slice(0, maxResults).map(card => card.name);
  }, [catalog, maxResults, options, value, rarityControls, showResults]);

  function choose(name: string) {
    setShowResults(false);
    onSelect(name);
    onChange("");
  }

  return <div className={`min-w-0 ${className}`}>
    <CardRarityControls value={rarityControls} onChange={next => { setRarityControls(next); setShowResults(true); }} />
    <div className="relative">
      <CardQueryInput
        type="search"
        value={value}
        onFocus={() => setShowResults(true)}
        onChange={(event) => { setShowResults(true); onChange(event.target.value); }}
        onKeyDown={(event) => {
          if (event.key === "Escape" && results.length) {
            event.preventDefault();
            setShowResults(false);
          }
          if (event.key !== "Enter") return;
          const selection = results.find(name => name === value) ?? results[0];
          if (!selection) return;
          event.preventDefault();
          choose(selection);
        }}
        placeholder={placeholder}
        aria-label={ariaLabel}
        autoComplete="off"
        className="min-h-12 w-full rounded-md border border-ctp-surface1 bg-ctp-base px-3 text-base text-ctp-text focus:border-ctp-blue focus:outline-none focus-visible:ring-2 focus-visible:ring-ctp-blue/30 sm:text-sm"
      />
      {results.length > 0 && <div role="listbox" aria-label="Matching cards" className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-ctp-surface1 bg-ctp-base p-1 shadow-xl">
        {results.map((name) => <button key={name} type="button" role="option" aria-selected="false" onClick={() => choose(name)} className="block min-h-12 w-full rounded-md px-3 py-2 text-left text-sm text-ctp-text hover:bg-ctp-surface0 focus:bg-ctp-surface0 focus:outline-none">{name}</button>)}
      </div>}
    </div>
  </div>;
}
