import AliceSearchArtwork from "../AliceSearchArtwork";
import { Link } from "react-router-dom";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { personalTagKey, usesPersonalTags, includeFilterValue, type PersonalTag, formatFilterQuery, parseFilterQuery, SEARCH_FACETS, filterValue, filterLabel, type SearchFacets, type SearchFacet } from "@gatcg/shared";
import Button from "../ui/Button";

/** One query and picker state; invalid drafts never replace the last applied filters. */
export default function FilterQuery({ personalTags, text, facets, onChange, allowed = Object.values(SEARCH_FACETS), allowText = true, actions, compact = false, searchVariant = "secondary", isLiteralName }: {
  personalTags?: PersonalTag[];
  actions?: ReactNode;
  compact?: boolean;
  searchVariant?: "primary" | "secondary";
  isLiteralName?: (value: string) => boolean;
  text: string; facets: SearchFacets & {tagMatchAny?: boolean}; onChange: (text: string, facets: SearchFacets) => void; allowed?: SearchFacet[]; allowText?: boolean;
}) {
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const included = [...facets.myTags ?? []].filter(value => !value.startsWith("-"));
  const any = facets.tagMatchAny && included.length > 1;
  const value = any ? [
    formatFilterQuery(text && parseFilterQuery(text).expression ? `(${text})` : text,
      {...facets, myTags:new Set([...facets.myTags ?? []].filter(v => v.startsWith("-")))}),
    "(" + included.map(v => formatFilterQuery("",{myTags:new Set([v])})).join(" OR ") + ")",
  ].filter(Boolean).join(" ") : formatFilterQuery(text, facets);
  const [draft, setDraft] = useState(value), [error, setError] = useState("");
  useEffect(() => { setDraft(value); setError(""); }, [value]);
  const partial = draft === value ? null : draft.match(/(?:^|[\s(])-?mytag:("[^"]*|[^\s"()]*)$/i);
  const suggested = partial && personalTags ? personalTags.filter(tag => personalTagKey(tag.name).includes(personalTagKey(partial[1].replace(/^"/,"")))).slice(0,6) : [];
  function submit() {
    if (any && draft === value) return;
    if (allowText && draft === value && isLiteralName?.(text.trim())) {
      setError("");
      return;
    }
    if (allowText && isLiteralName?.(draft.trim())) {
      setError("");
      onChange(draft.trim(), facets);
      return;
    }
    const parsed = parseFilterQuery(draft);
    if (usesPersonalTags(parsed) && !personalTags) {
      setError("Personal tag search requires a signed-in account in Index or Collection.");
      return;
    }
    if (!allowText && parsed.text.trim()) { setError("Use a field such as subtype:harmony, or choose cards below."); return; }
    const unsupported = [...Object.keys(parsed.facets), ...parsed.usedFacets ?? []].find(key => !allowed.includes(key as SearchFacet));
    if (parsed.error || unsupported) { setError(parsed.error ?? `${unsupported} is not available in this view.`); return; }
    setError("");
    const next: SearchFacets & {tagMatchAny?:boolean} = Object.fromEntries(allowed.map(key => [key, parsed.facets[key] ?? new Set()]));
    if (personalTags) next.tagMatchAny = false;
    onChange(parsed.text, next);
  }
  return <div className="my-3" data-component="FilterQuery">
    <div className="flex items-end gap-2"><AliceSearchArtwork reserveSpace className="flex-1"><input ref={input} aria-label="Search cards and filters" aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); submit(); } }} placeholder={allowText ? (compact ? "Search names or rules text…" : "Card name or -subtype:harmony") : "Filter deck contents: -subtype:harmony"} autoComplete="off" className="min-h-12 min-w-0 flex-1 rounded-md border border-ctp-surface1 bg-ctp-mantle px-3 text-base" /></AliceSearchArtwork><Button variant={searchVariant} onClick={submit}>Search</Button></div>
    {partial && suggested.length > 0 && <div className="mt-2 flex flex-wrap gap-2" aria-label="Suggested personal tags">
      {suggested.map(tag => <Button key={tag.id} size="sm" className="max-w-full break-words" onClick={() => {
        const prefix = draft.slice(0, draft.length - partial[1].length - "mytag:".length);
        input.current?.focus();
        setDraft(prefix + formatFilterQuery("",{myTags:new Set([includeFilterValue(tag.name)])}) + " ");
        setError("");
      }}>{tag.name} · {tag.cards.length}</Button>)}
    </div>}
    {!compact && <div className="flex flex-wrap items-center gap-2">{actions}<Link to="/cards/search-reference" target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center rounded text-sm text-ctp-blue underline focus-visible:outline-2">Search reference<span className="sr-only"> (opens in a new tab)</span></Link></div>}
    {error && <p id={errorId} role="alert" className="mt-2 text-sm text-ctp-red">{error}</p>}
    <div className="flex flex-wrap gap-2 empty:hidden [&:not(:empty)]:mt-2" aria-label="Active search filters">{Object.entries(SEARCH_FACETS).flatMap(([label, key]) => [...facets[key] ?? []].map(v => <Button size="sm" className="max-w-full break-words" key={`${key}:${v}`} aria-label={`Remove ${label} ${filterLabel(v)}`} onClick={() => onChange(text, { ...facets, [key]: new Set([...facets[key] ?? []].filter(item => item !== v)) })}>{v.startsWith('-') ? 'Exclude' : 'Include'} {label}: {filterValue(v)} ×</Button>))}</div>
  </div>;
}
