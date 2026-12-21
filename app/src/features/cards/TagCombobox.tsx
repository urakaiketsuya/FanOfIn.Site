import ArtTagIcon from "./ArtTagIcon";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CARD_TAG_CATEGORIES, resolveTag, canonicalCardTag, cardTagCategory, cardTagKey, type CardTagCategory } from "@gatcg/shared";
import { tagControl } from "./tagUi";

export interface TagOption { name: string; cardCount: number }
type Row = { kind: "tag"; name: string; cardCount: number; category: CardTagCategory } | { kind: "create"; name: string };

const MAX_OPTIONS = 24;
/** Searchable tag picker. Results are grouped by category and show how many cards use each tag. */
export default function TagCombobox({ value, onChange, onPick, images, aliases, tags, allowCreate, disabled, label = "Tag", describedBy }: {
  aliases?: ReadonlyMap<string, string>;
  images: ReadonlyMap<string, string>;
  onPick?: (name: string) => void;
  value: string; onChange: (value: string) => void; tags: readonly TagOption[];
  allowCreate: boolean; disabled?: boolean; label?: string; describedBy?: string;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = cardTagKey(resolveTag(value, aliases));
  const rows = useMemo<Row[]>(() => {
    const rank = (name: string) => {
      const key = cardTagKey(name);
      return key === query ? 2 : Number(key.startsWith(query));
    };
    const aliasMatches = new Set<string>();
    if (query) for (const [name, target] of aliases ?? []) {
      if (name.includes(query)) aliasMatches.add(target);
    }
    const matches = tags
      .filter(tag => !query || cardTagKey(tag.name).includes(query) || aliasMatches.has(tag.name))
      .sort((a, b) => rank(b.name) - rank(a.name) || b.cardCount - a.cardCount || a.name.localeCompare(b.name))
      .slice(0, MAX_OPTIONS)
      .map(tag => ({ kind: "tag" as const, name: tag.name, cardCount: tag.cardCount, category: cardTagCategory(tag.name) }));
    // Group by category, keeping the relevance order inside each group.
    const grouped = CARD_TAG_CATEGORIES.flatMap(category => matches.filter(row => row.category === category));
    const exact = tags.some(tag => cardTagKey(tag.name) === query);
    const create: Row[] = allowCreate && value.trim() && !exact ? [{ kind: "create", name: canonicalCardTag(value) }] : [];
    const ordered = exact ? [...grouped.filter(row => cardTagKey(row.name) === query),
      ...grouped.filter(row => cardTagKey(row.name) !== query)] : grouped;
    return [...ordered, ...create];
  }, [tags, query, value, allowCreate, aliases]);
  const current = Math.min(active, Math.max(rows.length - 1, 0));
  const optionId = (index: number) => `${id}-option-${index}`;
  useEffect(() => {
    if (open) document.getElementById(`${id}-option-${current}`)?.scrollIntoView({ block: "nearest" });
  }, [open, current, id]);
  function choose(row: Row) { (onPick ?? onChange)(row.name); setOpen(false); inputRef.current?.focus(); }
  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      setActive(rows.length ? (current + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length : 0);
    } else if (event.key === "Enter" && open && rows[current]) { event.preventDefault(); choose(rows[current]); }
    else if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
  }
  return <div className="relative flex flex-col gap-1 text-sm">
    <label htmlFor={id}>{label}</label>
    <input ref={inputRef} id={id} role="combobox" aria-expanded={open && rows.length > 0} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open && rows[current] ? optionId(current) : undefined} aria-describedby={describedBy}
      autoComplete="off" disabled={disabled} className={`${tagControl} w-full`} value={value} maxLength={100} placeholder={allowCreate ? "Search or create a tag" : "Search existing tags"}
      onChange={event => { onChange(event.target.value); setOpen(true); setActive(0); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKeyDown} />
    <ul id={listId} role="listbox" aria-label={`${label} suggestions`} hidden={!open || rows.length === 0}
      className="absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-xl border border-ctp-surface1 bg-ctp-base py-1 shadow-lg">
      {open && rows.map((row, index) => {
        const heading = row.kind === "tag" && (index === 0 || (rows[index - 1].kind === "tag" ? (rows[index - 1] as Extract<Row, { kind: "tag" }>).category : "") !== row.category);
        return <li key={`${row.kind}:${row.name}`} role="presentation">
          {heading && <p className="px-3 pt-2 pb-1 text-xs font-semibold text-ctp-subtext0">{row.category}</p>}
          {/* mousedown keeps focus in the input so blur does not close the list before the click lands. */}
          <div id={optionId(index)} role="option" aria-selected={index === current} onMouseDown={event => event.preventDefault()} onClick={() => choose(row)} onMouseMove={() => setActive(index)}
            className={`flex min-h-12 cursor-pointer items-center gap-2 px-2 py-2 transition-colors duration-200 ${index === current ? "bg-ctp-blue/10 font-semibold text-ctp-blue" : "hover:bg-ctp-surface0"}`}>
            {row.kind === "create"
              ? <span className="min-w-0 break-words"><span aria-hidden="true">＋ </span>Create new tag “{row.name}”</span>
              : <>
                {row.category !== "Gameplay" && <ArtTagIcon tag={row.name} image={images.get(row.name)} />}
                <span className="min-w-0 flex-1 break-words">{row.name}</span>
                <span className="shrink-0 text-xs text-ctp-subtext0">{row.cardCount} {row.cardCount === 1 ? "card" : "cards"}</span>
              </>}
          </div>
        </li>;
      })}
    </ul>
  </div>;
}
