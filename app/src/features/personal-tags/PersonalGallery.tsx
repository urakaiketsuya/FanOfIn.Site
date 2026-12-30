import { useMemo, useState } from "react";
import { personalTagKey, type Card, type PersonalTag } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import Panel from "../../components/ui/Panel";
import { Select, TextInput } from "../../components/ui/FormControl";
import { Dot, TagStatus } from "./TagControls";
import { starters } from "./usePersonalTags";
import type { PersonalTags, TagDisplay } from "./usePersonalTags";

export default function PersonalGallery({store,cards,open}: {store: PersonalTags; cards: Card[]; open: (tag: PersonalTag) => void}) {
  const [query,setQuery] = useState("");
  const [sort,setSort] = useState("name");
  const catalog = useMemo(() => new Map(cards.map(card => [card.uuid,card])), [cards]);
  if (store.status !== "ready") return <div className="mt-6"><TagStatus store={store}/></div>;
  const tags = store.tags.filter(tag => personalTagKey(tag.name).includes(personalTagKey(query))).sort((a,b) =>
    (sort === "count" ? b.cards.length-a.cards.length : sort === "recent" ? (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "") : 0) || a.name.localeCompare(b.name));
  return <section className="mt-5 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{store.tags.length ? `${store.tags.length} ${store.tags.length === 1 ? "tag" : "tags"} · ${store.byCard.size} unique ${store.byCard.size === 1 ? "card" : "cards"}` : "Create your first tag"}</h2>
      <Button variant="primary" onClick={() => store.show({})}>＋ New tag</Button>
    </div>
    {!store.tags.length ? <div className="flex flex-wrap gap-2">{starters.map(item => <Button key={item.name} className="inline-flex items-center gap-2"
      onClick={() => store.show({initial:item})}><Dot color={item.color}/>{item.name}</Button>)}</div> : <>
      <div className="flex flex-wrap items-end gap-2">
        <TextInput className="w-full flex-auto sm:w-auto" placeholder="Search tags" aria-label="Search tags" value={query} onChange={e => setQuery(e.target.value)}/>
        <Select aria-label="Sort tags" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="name">A–Z</option><option value="recent">Recently used</option><option value="count">Most cards</option>
        </Select>
        <Select aria-label="Tags on card tiles" value={store.display} onChange={e => store.changeDisplay(e.target.value as TagDisplay)}>
          <option value="compact">Icon only</option><option value="standard">Two tags</option><option value="expanded">All tags</option>
        </Select>
      </div>
      {!tags.length && <p role="status">No matching tags.</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tags.map(tag => <Panel key={tag.id} padding="sm" as="article" className="min-w-0">
          <button type="button" className="block min-h-control w-full rounded-lg text-left focus-visible:outline-2 focus-visible:outline-ctp-blue" onClick={() => open(tag)}>
            <span className="mb-2 flex items-center gap-2 text-lg font-semibold"><Dot color={tag.color}/><span className="min-w-0 break-words">{tag.name}</span></span>
            <div className="grid grid-cols-3 gap-2">{tag.cards.filter(id => catalog.has(id)).slice(0,3).map(id => {
              const card = catalog.get(id)!;
              return <div key={id} className="min-w-0"><CardArtTile card={card} name={card.name}/><span className="block break-words text-xs">{card.name}</span></div>;
            })}</div>
          </button>
          <div className="mt-2 flex items-center justify-between gap-1">
            <Button variant="ghost" onClick={() => open(tag)}>{tag.cards.length} {tag.cards.length === 1 ? "card" : "cards"} →</Button>
            <Button aria-label={`Edit ${tag.name}`} onClick={() => store.show({tag})}>Edit</Button>
          </div>
        </Panel>)}
      </div>
    </>}
  </section>;
}
