import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cardTagCategory, cardTagKey, tagRelationships, type CardTagLookup, type DirectoryEdit, type TagDirectory } from "@gatcg/shared";
import { accountApi } from "../../lib/accountApi";
import Button from "../../components/ui/Button";
import DialogSheet from "../../components/ui/DialogSheet";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { useCardCatalog } from "./useCardCatalog";
import TagCombobox, { type TagOption } from "./TagCombobox";
import ArtTagIcon from "./ArtTagIcon";
import { tagControl } from "./tagUi";

interface Props {
  tag: string;
  tags: TagOption[];
  images: Map<string, string>;
  lookup: CardTagLookup;
  directory: TagDirectory;
}

export default function TagManager(props: Props) {
  const [open, setOpen] = useState(false);
  const session = useQuery({ queryKey: ["tag-session"], queryFn: accountApi.session, retry: false });
  const user = session.data?.user;
  const permissions = useQuery({ queryKey: ["tag-proposals", user?.id, false, 0],
    queryFn: () => accountApi.tagProposals(), enabled: !!user, retry: false });
  if (!user || !permissions.data?.canReview) return null;
  return <>
    <Button onClick={() => setOpen(true)}>Manage tag</Button>
    {open && <Settings {...props} close={() => setOpen(false)} />}
  </>;
}

type Section = "Portrait" | "Aliases" | "Links" | "Merge";
const sections: Section[] = ["Portrait", "Aliases", "Links", "Merge"];

function Settings({ tag, tags, images, lookup, directory, close }: Props & { close: () => void }) {
  const [section, setSection] = useState<Section>("Portrait");
  const [value, setValue] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [limit, setLimit] = useState(12);
  const cards = useCardCatalog();
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: accountApi.editTagDirectory,
    onSuccess: updated => {
      client.setQueryData<Awaited<ReturnType<typeof accountApi.cardTagOverrides>>>(["card-tag-overrides"],
        prev => prev ? { ...prev, directory: updated } : prev);
      close();
    },
    onError: () => void client.invalidateQueries({ queryKey: ["card-tag-overrides"] }),
  });
  const edit = (action: DirectoryEdit["action"], input = value) =>
    save.mutate({ revision: directory.revision, tag, action, value: input });
  const options = tags.filter(t => t.name !== tag && cardTagCategory(t.name) !== "Gameplay");
  const selected = options.find(t => cardTagKey(t.name) === cardTagKey(value));
  const portraits = cards.flatMap(card => card.editions.filter(e => e.image && lookup.editions.get(e.uuid)?.has(tag))
    .map(edition => ({ edition, name: card.name })));
  const portrait = directory.portraits.find(p => p.tag === tag)?.edition;
  const links = tagRelationships(tag, directory, lookup.aliases);
  const picker = <TagCombobox tags={options} images={images} aliases={lookup.aliases} label={section === "Merge" ? "Duplicate tag" : "Related tag"}
    value={value} onChange={v => { setValue(v); setConfirm(false); }} allowCreate={false} />;
  return <DialogSheet title={tag} onDismiss={close} dismissible={!save.isPending}>
    <fieldset disabled={save.isPending} className="min-w-0 space-y-3">
      <Tabs baseId="manage-tag" wrap label="Manage tag" active={section} tabs={sections.map(key => ({ key, label: key }))}
        onChange={key => { setSection(key); setValue(""); setConfirm(false); save.reset(); }} />
      <TabPanel baseId="manage-tag" tab="Portrait" active={section}>
        {portrait && <Button onClick={() => edit("portrait", "")}>Use automatic portrait</Button>}
        {!portraits.length && <p>No tagged printings</p>}
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {portraits.slice(0, limit).map(({ edition, name }) =>
            <Button key={edition.uuid} aria-pressed={portrait === edition.uuid} className="flex min-w-0 flex-col items-center gap-1 aria-pressed:border-ctp-blue"
              onClick={() => edit("portrait", edition.uuid)}>
              <ArtTagIcon tag={tag} image={edition.image} />
              <span className="max-w-full break-words">{name}</span>
              <span className="text-xs">{edition.set.prefix} · {edition.collector_number}</span>
            </Button>)}
        </div>
        {portraits.length > limit && <Button onClick={() => setLimit(limit + 12)}>More printings</Button>}
      </TabPanel>
      <TabPanel baseId="manage-tag" tab="Aliases" active={section} className="space-y-3">
        <label className="flex flex-col gap-1">Alias<input className={tagControl} maxLength={100} value={value} onChange={e => setValue(e.target.value)} /></label>
        <Button disabled={!value.trim()} onClick={() => edit("alias")}>Add alias</Button>
        {directory.aliases.filter(a => a.target === tag).map(a => <div key={a.name} className="flex items-center justify-between gap-2">
          <span className="min-w-0 break-words">{a.name}</span>
          <Button aria-label={`Detach ${a.name}`} onClick={() => edit("detach", a.name)}>Detach</Button>
        </div>)}
      </TabPanel>
      <TabPanel baseId="manage-tag" tab="Links" active={section} className="min-h-72 space-y-3">
        {section === "Links" && picker}
        <div className="flex gap-2">
          <Button disabled={!selected} onClick={() => edit("link")}>Link tags</Button>
          <Button disabled={!selected} onClick={() => edit("hide")}>Hide link</Button>
        </div>
        {[...links].map(([name, hidden]) => <div key={name} className="flex items-center justify-between gap-2">
          <span className="min-w-0 break-words">{name} · {hidden ? "Hidden" : "Linked"}</span>
          <Button aria-label={`Reset link to ${name}`} onClick={() => edit("reset", name)}>Reset</Button>
        </div>)}
      </TabPanel>
      <TabPanel baseId="manage-tag" tab="Merge" active={section} className="min-h-72 space-y-3">
        {section === "Merge" && picker}
        {selected && <p className="break-words">{selected.name} ({selected.cardCount} cards) → {tag}</p>}
        {confirm && selected ? <>
          <p className="break-words">{selected.name} will become an alias of {tag}.</p>
          <Button variant="danger" onClick={() => edit("merge")}>Confirm merge</Button>
        </> : <Button disabled={!selected} onClick={() => setConfirm(true)}>Review merge</Button>}
      </TabPanel>
    </fieldset>
    {save.isPending && <p role="status">Saving…</p>}
    {save.error && <p role="alert">{save.error.message}</p>}
  </DialogSheet>;
}
