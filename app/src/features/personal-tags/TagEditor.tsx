import { useState } from "react";
import { PERSONAL_TAG_COLORS, personalTagKey, type PersonalTag, type PersonalTagInput } from "@gatcg/shared";
import CardArtTile from "../../components/CardArtTile";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import { TextInput } from "../../components/ui/FormControl";
import { Dot, TagStatus } from "./TagControls";
import { type PersonalTags, starters } from "./usePersonalTags";

export default function TagEditor({store}: {store: PersonalTags}) {
  if (!store.editor) return null;
  return <Sheet key={store.userId} store={store}/>;
}

function Sheet({store}: {store: PersonalTags}) {
  const {card, tag, initial} = store.editor!;
  const [mode, setMode] = useState<"assign" | "edit" | "delete">(card ? "assign" : "edit");
  const [query,setQuery] = useState("");
  const [input,setInput] = useState<PersonalTagInput>({ name:tag?.name ?? initial?.name ?? "", color:tag?.color ?? initial?.color ?? "green" });
  const [failed, setFailed] = useState<PersonalTag>();
  const close = () => store.show();
  const search = personalTagKey(query);
  const assigned = card ? store.byCard.get(card.uuid) ?? [] : [];
  const matches = store.tags.filter(t => personalTagKey(t.name).includes(search));
  const available = matches.filter(t => !assigned.includes(t));
  const recent = available.filter(t => t.lastUsedAt).sort((a,b) => b.lastUsedAt!.localeCompare(a.lastUsedAt!)).slice(0,5);
  const groups = [
    { label:"Assigned", items:matches.filter(t => assigned.includes(t)) },
    { label:"Recent", items:recent },
    { label:"All tags", items:available.filter(t => !recent.includes(t)) },
  ];
  const duplicate = store.tags.some(t => t.id !== tag?.id && personalTagKey(t.name) === personalTagKey(input.name));
  const dirty = mode === "edit" && (input.name !== (tag?.name ?? "") || input.color !== (tag?.color ?? "green"));
  async function toggle(target: PersonalTag) {
    if (!card) return;
    setFailed(undefined);
    setFailed(await store.toggle(target,card.uuid) ? undefined : target);
  }
  async function save() {
    if (!await store.save(input)) return;
    if (!card) return close();
    setMode("assign");
    setQuery("");
  }
  const title = mode === "delete" ? "Delete tag?" : mode === "assign" ? "My tags" : tag ? "Edit tag" : "Create tag";
  return <DialogSheet title={title} bottomOnMobile dirty={dirty} dismissible={!store.busy} onDismiss={close}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {store.error && <p role="alert" className="w-full break-words text-sm text-ctp-red">{store.error} {failed && <Button onClick={() => void toggle(failed)}>Retry</Button>}</p>}
      {mode === "assign" || store.status !== "ready" ? <Button disabled={store.busy} onClick={close}>Done</Button>
        : mode === "delete" && tag ? <>
          <Button disabled={store.busy} onClick={() => setMode("edit")}>Cancel</Button>
          <Button variant="danger" disabled={store.busy} onClick={async () => { if (await store.remove(tag.id)) close(); }}>Delete tag</Button>
        </> : <>
          {tag && <Button className="mr-auto" disabled={store.busy} variant="danger" onClick={() => setMode("delete")}>Delete</Button>}
          {card && <Button disabled={store.busy} onClick={() => setMode("assign")}>Back</Button>}
          <Button variant="primary" disabled={store.busy || duplicate || !input.name.trim() || [...input.name.trim()].length > 40} onClick={() => void save()}>
            {store.busy ? "Saving…" : tag ? "Save changes" : card ? "Create and apply" : "Create tag"}
          </Button>
        </>}
    </div>}>
    {card && <div className="mb-4 flex items-center gap-3"><div className="w-16 shrink-0"><CardArtTile card={card} name={card.name}/></div>
      <div><h3 className="font-semibold">{card.name}</h3><p className="text-sm text-ctp-subtext1">{assigned.length} / 25 tags</p></div></div>}
    {store.status !== "ready" ? <TagStatus store={store} card={card}/> : mode === "delete" && tag ?
      <p className="break-words">Delete “{tag.name}” from {tag.cards.length} {tag.cards.length === 1 ? "card" : "cards"}? Your decks and collection will stay unchanged.</p>
      : mode === "edit" ? <div className="space-y-4">
        <label className="block text-sm">Tag name<TextInput className="mt-1 w-full" value={input.name} onChange={e => setInput({...input,name:e.target.value})}/></label>
        {duplicate && <p role="alert">You already have a tag with that name.</p>}
        {[...input.name.trim()].length > 40 && <p role="alert">Use up to 40 characters.</p>}
        <fieldset><legend className="text-sm">Color</legend><div className="mt-1 flex flex-wrap gap-1">
          {PERSONAL_TAG_COLORS.map(color => <Button key={color} aria-label={color} aria-pressed={input.color === color}
            className="flex items-center justify-center p-0" variant={input.color === color ? "secondary" : "ghost"}
            onClick={() => setInput({...input,color})}><Dot color={color}/>{input.color === color && "✓"}</Button>)}
        </div></fieldset>
        <div className="flex items-center gap-2 rounded-xl bg-ctp-mantle p-3"><Dot color={input.color}/><span className="min-w-0 break-words">{input.name || "Tag preview"}</span></div>
      </div> : <>
        <TextInput className="w-full" autoComplete="off" aria-label="Search or create a tag" placeholder="Search or create a tag" value={query} onChange={e => setQuery(e.target.value)}/>
        {!store.tags.some(t => personalTagKey(t.name) === search) && <Button className="mt-2 w-full break-words text-left text-ctp-blue" disabled={store.busy}
          onClick={() => { setInput({name:query.trim(),color:"green"}); setMode("edit"); }}>＋ Create {search ? `“${query.trim()}”` : "tag"}</Button>}
        {!store.tags.length && !search && <div className="mt-4 flex flex-wrap gap-2">{starters.map(item => <Button key={item.name} className="inline-flex items-center gap-2" disabled={store.busy}
          onClick={() => { setInput(item); setMode("edit"); }}><Dot color={item.color}/>{item.name}</Button>)}</div>}
        {groups.map(({label,items}) => items.length > 0 && <section key={label}>
          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wide text-ctp-subtext1">{label}</h3>
          {items.map(t => <Button key={t.id} variant="ghost" className="flex w-full items-center gap-3 text-left"
            disabled={store.busy} aria-pressed={assigned.includes(t)} onClick={() => void toggle(t)}>
            <Dot color={t.color}/><span className="min-w-0 flex-1 break-words">{t.name}</span>{assigned.includes(t) ? "✓" : "＋"}
          </Button>)}
        </section>)}
      </>}
  </DialogSheet>;
}
