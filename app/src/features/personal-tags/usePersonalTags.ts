import { createContext, useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { includeFilterValue, parseFilterQuery, personalTagKey, usesPersonalTags, type Card, type PersonalTag, type PersonalTagInput, type PersonalTagBatch, type PersonalTagLibrary } from "@gatcg/shared";
import { accountApi, AccountApiError } from "../../lib/accountApi";
import { CARD_FILTER_PARAMS, useUrlFilters } from "../../components/filters/useUrlFilters";
import { emptyFilterState, type CardFilterState } from "../cards/filters";

type Editor = { card?: Card; tag?: PersonalTag; initial?: PersonalTagInput };
const empty: PersonalTag[] = [];
export type TagDisplay = "compact" | "standard" | "expanded";
export function usePersonalTags() {
  const [library, setLibrary] = useState<PersonalTagLibrary>();
  const [status, setStatus] = useState<"loading" | "ready" | "guest" | "error">("loading");
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const revision = useRef(0);
  const saving = useRef(false);
  const owner = useRef<string | undefined>(undefined);
  const [display, setDisplay] = useState<TagDisplay>(() => {
    try {
      const mode = localStorage.getItem("personal-tag-display");
      if (mode === "compact" || mode === "expanded") return mode;
    } catch { /* Storage may be disabled. */ }
    return "standard";
  });
  function changeDisplay(mode: TagDisplay) {
    setDisplay(mode);
    try { localStorage.setItem("personal-tag-display", mode); } catch { /* In-memory preference. */ }
  }
  const refresh = useCallback(async () => {
    if (saving.current) return;
    const request = ++revision.current;
    try {
      const result = await accountApi.personalTags();
      if (request !== revision.current) return;
      if (owner.current && owner.current !== result.userId) {
        setEditor(undefined);
        setError("");
      }
      owner.current = result.userId;
      setLibrary(result);
      setStatus("ready");
    } catch (reason) {
      if (request !== revision.current) return;
      setLibrary(undefined);
      setStatus(reason instanceof AccountApiError && reason.status === 401 ? "guest" : "error");
    }
  }, []);
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [refresh]);
  const tags = library?.tags ?? empty;
  const byCard = useMemo(() => {
    const map = new Map<string, PersonalTag[]>();
    for (const tag of tags) for (const uuid of tag.cards) {
      const group = map.get(uuid) ?? [];
      group.push(tag);
      map.set(uuid, group);
    }
    return map;
  }, [tags]);
  const lookup = useMemo(() => library && new Map([...byCard].map(([uuid, values]) =>
    [uuid, values.map(tag => personalTagKey(tag.name))])), [library, byCard]);

  function show(target?: Editor) {
    setEditor(target);
    setError("");
  }
  async function write(action: () => Promise<unknown>, optimistic?: PersonalTag[]) {
    if (!library || saving.current) return false;
    saving.current = true;
    revision.current++;
    setBusy(true);
    setError("");
    let saved = false;
    if (optimistic) setLibrary({ ...library, tags: optimistic });
    try {
      await action();
      saved = true;
      return true;
    } catch (reason) {
      setLibrary(library);
      if (reason instanceof AccountApiError && reason.status === 401) {
        setLibrary(undefined);
        setStatus("guest");
      }
      setError(reason instanceof Error ? reason.message : "Could not save this change.");
      return false;
    } finally {
      saving.current = false;
      if (!optimistic && saved) await refresh();
      setBusy(false);
    }
  }
  function toggle(tag: PersonalTag, uuid: string) {
    const add = !tag.cards.includes(uuid);
    return write(() => accountApi.assignPersonalTag(tag.id, uuid, add), tags.map(t => t.id !== tag.id ? t : {
      ...t, cards: add ? [uuid, ...t.cards] : t.cards.filter(card => card !== uuid),
      lastUsedAt: add ? new Date().toISOString() : t.lastUsedAt,
    }));
  }
  function save(input: PersonalTagInput) {
    return write(() => editor?.tag ? accountApi.editPersonalTag(editor.tag.id, input) : accountApi.createPersonalTag(input, editor?.card?.uuid));
  }
  async function create(name: string) {
    let id: string | undefined;
    await write(async () => {
      id = (await accountApi.createPersonalTag({name, color:"green"})).id;
    });
    return id;
  }
  const batch = (input: PersonalTagBatch) => write(() => accountApi.batchPersonalTags(input));
  const remove = (id: string) => write(() => accountApi.deletePersonalTag(id));
  return { create, batch, userId: library?.userId, tags, byCard, lookup, status, refresh, editor, show, busy, error, toggle, save, remove, display, changeDisplay };
}

export type PersonalTags = ReturnType<typeof usePersonalTags>;
export const PersonalContext = createContext<{ store: PersonalTags; filter?: (tag: PersonalTag) => void } | null>(null);

// Private terms, including mixed boolean expressions, never enter share URLs.
export function usePersonalFilters(store: PersonalTags, prefix = "") {
  const [url, setUrl] = useUrlFilters(emptyFilterState, prefix, CARD_FILTER_PARAMS);
  const [local, setLocal] = useState<Pick<CardFilterState, "myTags" | "tagStatus" | "tagMatchAny"> & { owner?: string; expression?: string }>({});
  const filters = useMemo(() => {
    const active = local.owner === store.userId ? local : {};
    return { ...url, name: active.expression ?? url.name, myTags: active.myTags, tagStatus: active.tagStatus,
      tagMatchAny: active.tagMatchAny, personalLookup: store.lookup };
  }, [url, local, store.userId, store.lookup]);
  function update(action: SetStateAction<CardFilterState>) {
    const next = typeof action === "function" ? action(filters) : action;
    const expression = usesPersonalTags(parseFilterQuery(next.name)) ? next.name : undefined;
    setLocal({ owner: store.userId, expression, myTags: next.myTags, tagStatus: next.tagStatus, tagMatchAny: next.tagMatchAny });
    setUrl({ ...next, name: expression ? "" : next.name });
  }
  function filter(tag: PersonalTag, reset = false) {
    update({ ...(reset ? emptyFilterState() : filters), myTags: new Set([includeFilterValue(personalTagKey(tag.name))]), tagStatus: new Set(), tagMatchAny: false });
  }
  return { filters, update, filter };
}

export const starters: PersonalTagInput[] = [
  { name:"Staple", color:"green" }, { name:"Favorite", color:"pink" },
  { name:"Control", color:"blue" }, { name:"Combo Piece", color:"mauve" },
  { name:"Testing", color:"yellow" }, { name:"Wishlist", color:"peach" },
  { name:"Trade", color:"red" }, { name:"Upgrade", color:"sky" },
];
