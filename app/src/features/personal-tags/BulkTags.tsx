import { useContext, useRef, useState, type ReactNode } from "react";
import { MAX_TAG_BATCH_PAIRS, personalTagKey, type Card } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import CardResult from "../../components/CardResult";
import GroupedCardResults from "../../components/GroupedCardResults";
import DialogSheet from "../../components/ui/DialogSheet";
import Button from "../../components/ui/Button";
import { TextInput } from "../../components/ui/FormControl";
import { PersonalContext, type PersonalTags } from "./usePersonalTags";
import { Dot } from "./TagControls";

type Props = { cards: Card[]; children: ReactNode; disabled?: boolean };
export default function BulkTags(props: Props) {
  const context = useContext(PersonalContext);
  if (!context || context.store.status !== "ready" || props.disabled) return props.children;
  return <Selection key={context.store.userId} {...props} store={context.store}/>;
}

function Selection({store, cards, children}: Props & {store:PersonalTags}) {
  const [selected, setSelected] = useState<Map<string,Card>>();
  const [review, setReview] = useState(false);
  const [receipt, setReceipt] = useState<string>();
  const anchor = useRef<string | undefined>(undefined);
  const unique = new Map<string,Card>();
  for (const card of cards) if (!unique.has(card.uuid)) unique.set(card.uuid,card);
  const pool = [...unique.values()];
  const hidden = selected && [...selected.keys()].filter(id => !unique.has(id)).length;
  function reset() {
    setSelected(undefined);
    setReview(false);
    anchor.current = undefined;
  }
  if (!selected) return <>
    <div className="my-2 flex flex-wrap items-center gap-2">
      <Button onClick={() => {setSelected(new Map()); setReceipt(undefined);}}>Tag multiple</Button>
      {receipt && <><span role="status">Tags updated</span>
        <Button disabled={store.busy} onClick={async () => {
          if (await store.batch({requestId:receipt,undo:true})) setReceipt(undefined);
        }}>Undo</Button>
        {store.error && <p role="alert">{store.error}</p>}</>}
    </div>
    {children}
  </>;
  return <section aria-label="Select cards to tag" className="my-2 [&_button]:scroll-mt-52">
    <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-ctp-blue bg-ctp-base p-2 shadow-lg">
      <span role="status" className="mr-auto text-sm">{selected.size} selected{hidden ? ` · ${hidden} hidden` : ""}</span>
      <Button disabled={!selected.size} variant="primary" onClick={()=>setReview(true)}>Edit tags</Button>
      <Button variant="ghost" onClick={reset}>Cancel</Button>
    </div>
    <div className="my-2 flex flex-wrap items-center gap-2">
      <Button disabled={!pool.length} onClick={()=>setSelected(new Map([...selected,...unique]))}>Select all ({pool.length})</Button>
      <Button disabled={!selected.size} onClick={()=>{setSelected(new Map()); anchor.current=undefined;}}>Clear</Button>
      {pool.length !== cards.length && <span>{cards.length} printings · {pool.length} unique cards</span>}
      {!pool.length && <span role="status">No matching cards</span>}
    </div>
    <GroupedCardResults items={pool} cardFor={card=>card} resultKey={JSON.stringify([...unique.keys()])}>
      {page=><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {page.map(card=><CardResult key={card.uuid} card={card} name={card.name} selected={selected.has(card.uuid)}
          onSelect={event=>{
            const next = new Map(selected);
            const start = pool.findIndex(c=>c.uuid===anchor.current);
            const end = pool.indexOf(card);
            if (event.shiftKey && start >= 0) {
              for (const c of pool.slice(Math.min(start,end),Math.max(start,end)+1)) next.set(c.uuid,c);
            } else if (!next.delete(card.uuid)) next.set(card.uuid,card);
            anchor.current = card.uuid;
            setSelected(next);
          }}/>)}
      </div>}
    </GroupedCardResults>
    {review && <Review store={store} selected={selected} close={()=>setReview(false)}
      finish={id=>{reset();setReceipt(id);}}/>}
  </section>;
}

function Review({store, selected, close, finish}: {
  store:PersonalTags; selected:Map<string,Card>; close:()=>void; finish:(id:string)=>void;
}) {
  const [draft, setDraft] = useState(new Map<string,"add"|"remove">());
  const [query,setQuery] = useState("");
  const [requestId,setRequestId] = useState(()=>crypto.randomUUID());
  const [createFailed,setCreateFailed] = useState(false);
  const [failed,setFailed] = useState(false);
  const tags = store.tags.map(tag=>({...tag,count:tag.cards.filter(id=>selected.has(id)).length}));
  const matches = tags.filter(tag=>personalTagKey(tag.name).includes(personalTagKey(query)));
  const stale = [...draft.keys()].some(id=>!tags.some(tag=>tag.id===id));
  const changes = tags.reduce((n,t)=>n+(draft.get(t.id)==="add" ? selected.size-t.count : draft.has(t.id) ? t.count : 0),0);
  const large = selected.size*draft.size > MAX_TAG_BATCH_PAIRS;
  function choose(id:string,action:"add"|"remove") {
    const next = new Map(draft);
    if (next.get(id)===action) next.delete(id);
    else next.set(id,action);
    setRequestId(crypto.randomUUID());
    setDraft(next);
    setCreateFailed(false);
    setFailed(false);
  }
  async function apply() {
    const ids = (action:string)=>[...draft].filter(([,value])=>value===action).map(([id])=>id);
    if (await store.batch({requestId,cardUuids:[...selected.keys()],addTagIds:ids("add"),removeTagIds:ids("remove")})) finish(requestId);
    else setFailed(true);
  }
  return <DialogSheet title={`Tag ${selected.size} selected`} dirty={!!draft.size} bottomOnMobile onDismiss={()=>{if(!store.busy)close();}}
    footer={<div className="space-y-2">
      {failed && <p role="alert">{store.error}</p>}
      {large && <p role="alert">Choose fewer cards or tags. The limit is {MAX_TAG_BATCH_PAIRS} card and tag pairs.</p>}
      {stale && <p role="alert">A tag was deleted. Reopen this review.</p>}
      <Button className="w-full" variant="primary" disabled={store.busy || large || stale || (!changes && !failed)}
        onClick={apply}>{store.busy ? "Saving…" : failed ? "Retry" : `Apply changes (${changes})`}</Button>
    </div>}>
    <div className="grid grid-cols-4 gap-2">
      {[...selected.values()].slice(0,4).map(card=><div key={card.uuid}>
        <CardArtTile name={card.name} card={card}/><p className="break-words text-xs">{card.name}</p>
      </div>)}
    </div>
    <details><summary className="min-h-12 cursor-pointer py-3">Review selected cards</summary>
      <ul className="max-h-40 overflow-auto">{[...selected.values()].map(card=><li key={card.uuid}>{card.name}</li>)}</ul>
    </details>
    <TextInput className="mb-2 w-full" aria-label="Find a tag" placeholder="Find or create a tag" value={query} onChange={e=>setQuery(e.target.value)}/>
    {personalTagKey(query) && !matches.some(tag=>personalTagKey(tag.name)===personalTagKey(query)) &&
      <Button className="max-w-full break-words" disabled={store.busy} onClick={async ()=>{
        const id = await store.create(query.trim());
        setCreateFailed(!id);
        if (id) {
          choose(id,"add");
          setQuery("");
        }
      }}>Create “{query.trim()}”</Button>}
    {createFailed && <p role="alert">{store.error}</p>}
    {!tags.length && !query && <p role="status">Enter a name to create your first tag.</p>}
    {matches.map(tag=>{
      const all = tag.count===selected.size;
      const partial = !all && tag.count>0;
      const action = draft.get(tag.id);
      return <div key={tag.id} className="flex items-center gap-2 border-b border-ctp-surface1">
        <Button variant="ghost" disabled={store.busy} className="flex min-w-0 flex-1 items-center gap-2 text-left"
          aria-pressed={action ? action==="add" : partial ? "mixed" : all}
          onClick={()=>choose(tag.id,action ?? (all ? "remove" : "add"))}>
          <Dot color={tag.color}/><span className="min-w-0 flex-1 break-words">{tag.name}</span>
          <span>{action==="add" ? `+ ${selected.size-tag.count}` : action==="remove" ? `− ${tag.count}` : `${all?"✓":partial?"−":"○"} ${tag.count}/${selected.size}`}</span>
        </Button>
        {partial && !action && <Button disabled={store.busy} aria-label={`Remove ${tag.name} from selection`} onClick={()=>choose(tag.id,"remove")}>Remove</Button>}
      </div>;
    })}
  </DialogSheet>;
}
