import { useContext, useState } from "react";
import { Link } from "react-router-dom";
import { includeFilterValue, personalTagKey, toggleFilterValue, type Card, type TagColor } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { Select, TextInput } from "../../components/ui/FormControl";
import type { CardFilterState } from "../cards/filters";
import { PersonalContext, type PersonalTags } from "./usePersonalTags";

const dots: Record<TagColor, string> = {
  green:"bg-ctp-green", blue:"bg-ctp-blue", mauve:"bg-ctp-mauve", peach:"bg-ctp-peach",
  yellow:"bg-ctp-yellow", red:"bg-ctp-red", pink:"bg-ctp-pink", teal:"bg-ctp-teal",
  sky:"bg-ctp-sky", lavender:"bg-ctp-lavender", maroon:"bg-ctp-maroon", rosewater:"bg-ctp-rosewater",
};
export function Dot({color}: {color: TagColor}) {
  return <span aria-hidden="true" className={`inline-block size-3 shrink-0 rounded-full ${dots[color]}`} />;
}
export function TagStatus({store, card}: {store: PersonalTags; card?: Card}) {
  if (store.status === "guest") return <Link className="inline-flex min-h-control items-center rounded-lg bg-ctp-blue px-4 font-semibold text-ctp-base"
    to="/account" onClick={() => {
      try { sessionStorage.setItem("tag-sign-in", JSON.stringify({ slug: card?.slug, time: Date.now() })); } catch { /* Account still accessible. */ }
    }}>Sign in to use personal tags</Link>;
  if (store.status === "error") return <div role="alert">Could not load your tags. <Button onClick={store.refresh}>Retry</Button></div>;
  return <p role="status">Loading tags…</p>;
}
export function TagAction({card, detail = false, hideEditor = false}: {card: Card; detail?: boolean; hideEditor?: boolean}) {
  const ctx = useContext(PersonalContext);
  if (!ctx) return null;
  const { store, filter } = ctx;
  const tags = store.byCard.get(card.uuid) ?? [];
  const visible = tags.slice(0, detail || store.display === "expanded" ? tags.length : store.display === "compact" ? 0 : 2);
  const open = () => store.show({card});
  if (hideEditor && !visible.length) return null;
  return <div className={detail ? "mt-4 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-3" : "flex min-w-0 flex-wrap items-center gap-1"}>
    {!hideEditor && <div className={detail ? "flex items-center justify-between gap-2" : "absolute end-2 top-2 rounded-lg bg-ctp-base/95 shadow-sm"}>
      {detail && <h2 className="text-sm font-semibold">My tags</h2>}
      <Button size="sm" variant="ghost" aria-label={`Manage my tags for ${card.name}`} aria-haspopup="dialog" onClick={open}
        title={tags.length ? `My tags (${tags.length})` : "Add a personal tag"} className="inline-flex items-center justify-center gap-1.5">
        <svg aria-hidden="true" viewBox="0 0 24 24" className={`size-5 ${tags.length ? "text-ctp-blue" : ""}`} fill={tags.length ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8"><path d="M3 3h9l9 9-9 9-9-9Z" strokeLinejoin="round"/><circle cx="8" cy="8" r="1.6" className={tags.length ? "text-ctp-base" : ""} fill="currentColor" stroke="none"/></svg>
        {detail ? "Edit" : visible.length > 0 && tags.length > visible.length ? `+${tags.length - visible.length}` : null}
      </Button>
    </div>}
    {visible.map(tag => <Button key={tag.id} size="sm" variant="ghost" className="inline-flex max-w-full items-center gap-1.5 px-1" onClick={() => filter ? filter(tag) : open()}>
      <Dot color={tag.color}/><span className="min-w-0 break-words">{tag.name}</span>
    </Button>)}
  </div>;
}

export function PersonalFilter({filters, onChange, available}: {available?: ReadonlySet<string>; filters: CardFilterState; onChange: (filters: CardFilterState) => void}) {
  const ctx = useContext(PersonalContext);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  if (!ctx) return null;
  const { store } = ctx;
  const selected = filters.myTags ?? new Set<string>();
  const matching = store.tags.filter(tag => personalTagKey(tag.name).includes(personalTagKey(query)));
  const count = selected.size + (filters.tagStatus?.size ?? 0);
  const close = () => { setOpen(false); setQuery(""); };
  return <>
    <Button aria-haspopup="dialog" onClick={() => setOpen(true)}>My tags{count ? ` (${count})` : ""}</Button>
    {open && <DialogSheet title="Filter by my tags" bottomOnMobile onDismiss={close} footer={<div className="flex justify-between gap-2">
      <Button variant="ghost" onClick={() => onChange({...filters, myTags:new Set(), tagStatus:new Set(), tagMatchAny:false})}>Clear tags</Button>
      <Button variant="primary" onClick={close}>Show cards</Button></div>}>
      {store.status !== "ready" ? <TagStatus store={store}/> : <>
        <div className="mb-3 flex flex-wrap gap-2">
          <Select aria-label="Tag status" value={[...filters.tagStatus ?? []][0] ?? ""} onChange={e => onChange({...filters, tagStatus:new Set(e.target.value ? [e.target.value] : [])})}>
            <option value="">All cards</option><option value="TAGGED">Tagged</option><option value="UNTAGGED">Untagged</option>
          </Select>
          <Select aria-label="Match selected tags" value={filters.tagMatchAny ? "any" : "all"} onChange={e => onChange({...filters, tagMatchAny:e.target.value === "any"})}>
            <option value="all">Match all</option><option value="any">Match any</option>
          </Select>
        </div>
        <TextInput className="mb-2 w-full" placeholder="Find a tag" aria-label="Find a tag" value={query} onChange={e => setQuery(e.target.value)}/>
        {!store.tags.length && <p>Create your first tag on a card in Index or Collection.</p>}
        {!!store.tags.length && !matching.length && <p role="status">No matching tags.</p>}
        {available && !!matching.length && <p className="text-xs text-ctp-subtext1">Matching cards / total tagged</p>}
        {matching.map(tag => {
          const key = includeFilterValue(personalTagKey(tag.name));
          return <Button variant="ghost" className="flex w-full items-center gap-3 text-left" key={tag.id} aria-pressed={selected.has(key)}
            onClick={() => onChange({...filters, myTags: toggleFilterValue(selected, key)})}>
            <Dot color={tag.color}/><span className="min-w-0 flex-1 break-words">{tag.name}</span>{available && `${tag.cards.filter(uuid=>available.has(uuid)).length} / `}{tag.cards.length} {selected.has(key) && "✓"}
          </Button>;
        })}
      </>}
    </DialogSheet>}
  </>;
}
