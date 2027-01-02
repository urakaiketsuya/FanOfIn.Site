import { collectionEntryKey } from "./collection-types.js";
import type { BinderItem, TradeLine } from './trade-types.js';
import type { CollectionEntry, CollectionCardTracking } from './collection-types.js';
import { cardLocationState, collectionLocationIndex } from './cardLocations.js';

/** Listings are intent, reservations are commitments. Printing pools remain distinct. */
export function tradeAvailability(cardUuid: string, entries: CollectionEntry[], record: CollectionCardTracking | undefined, items: BinderItem[]) {
  const state = cardLocationState(cardUuid, entries, record ? {...record,tradeReservedQuantity:0} : undefined);
  const listed = items.filter(item => item.kind === 'available' && item.cardUuid === cardUuid);
  const reserved = listed.reduce((sum,item) => sum + item.reservedQuantity,0);
  const published = listed.reduce((sum,item) => sum + item.quantity,0);
  return {...state, reserved, published, free: Math.max(0,state.unassigned-reserved), listable:Math.max(0,state.unassigned-published)};
}

/** Deterministically cap public availability when ownership or locations change. */
export function effectiveBinderItems(entries: CollectionEntry[], records: CollectionCardTracking[], items: BinderItem[]): BinderItem[] {
  // Compute capacity once per card. Listing reservations below are authoritative.
  const locations = collectionLocationIndex(entries, records.map(r => ({...r, tradeReservedQuantity: 0})));
  const remaining = new Map<string,number>();
  const pools = new Map<string,number>();
  for(const entry of entries) pools.set(collectionEntryKey(entry),entry.ownedQuantity);
  for(const item of items) if(item.kind==='available') {
    const capacity = remaining.get(item.cardUuid) ?? locations.get(item.cardUuid)?.unassigned ?? 0;
    remaining.set(item.cardUuid, Math.max(0, capacity - item.reservedQuantity));
    const k=collectionEntryKey(item); pools.set(k,Math.max(0,(pools.get(k)??0)-item.reservedQuantity));
  }
  return [...items].sort((a,b)=>a.id.localeCompare(b.id)).map(item=>{
    if(item.kind!=='available') return item;
    const k=collectionEntryKey(item);
    const free=Math.max(0,Math.min(item.quantity-item.reservedQuantity,remaining.get(item.cardUuid)??0,pools.get(k)??0));
    remaining.set(item.cardUuid,(remaining.get(item.cardUuid)??0)-free); pools.set(k,(pools.get(k)??0)-free);
    return {...item,quantity:item.reservedQuantity+free};
  });
}

type Want = Pick<BinderItem, "id" | "cardUuid" | "editionUuid" | "condition" | "language" | "finish" | "acceptsAlternatives" | "quantity">;

/** Only the want can relax a preference. Alternative printings never relax finish, condition or language. */
function matchesPreferences(available: Pick<TradeLine, "cardUuid" | "editionUuid" | "finish" | "condition" | "language">, wanted: Want) {
  return available.cardUuid === wanted.cardUuid
    && (wanted.condition === "Any" || available.condition === wanted.condition)
    && (wanted.language === "Any" || available.language === wanted.language)
    && ((wanted.finish ?? "unspecified") === "unspecified" || available.finish === wanted.finish)
    && (!wanted.editionUuid || wanted.acceptsAlternatives || available.editionUuid === wanted.editionUuid);
}

export function binderItemsMatch(available: BinderItem, wanted: BinderItem): boolean {
  return available.kind === "available" && wanted.kind === "wanted"
    && available.quantity > available.reservedQuantity && matchesPreferences(available, wanted);
}

function specificity(want: Want) {
  return Number(!!want.editionUuid && !want.acceptsAlternatives)
    + Number((want.finish ?? "unspecified") !== "unspecified")
    + Number(want.condition !== "Any") + Number(want.language !== "Any");
}

/** Allocate actual incoming copies once, with narrower requests first. Never net outgoing copies against receipts. */
export function wishlistReductions(received: TradeLine[], wants: Want[]) {
  const changes: { id: string; remaining: number }[] = [];
  for (const card of new Set(received.map(line => line.cardUuid))) {
    const lines = received.filter(line => line.cardUuid === card);
    const requests = wants.filter(want => want.cardUuid === card)
      .sort((a, b) => specificity(b) - specificity(a) || a.id.localeCompare(b.id));
    if (!requests.length) continue;
    const used = allocateCopies(requests.map(w => w.quantity), lines.map(l => l.quantity),
      (i, j) => matchesPreferences(lines[j], requests[i]), "ordered");
    requests.forEach((want, i) => {
      if (used[i]) changes.push({ id: want.id, remaining: want.quantity - used[i] });
    });
  }
  return changes;
}

// Capacitated bipartite matching. Reverse edges let a narrow want reclaim
// a printing already allocated to a flexible want, without expanding copies.
export function matchedOffers(from: BinderItem[], to: BinderItem[]) {
  // Cards never compete across UUIDs. Preserve ID order within each flow
  // and restore global offer order after combining the independent results.
  const groups = new Map<string, { offers: BinderItem[]; wants: BinderItem[] }>();
  for (const offer of from) {
    if (offer.kind !== "available") continue;
    let group = groups.get(offer.cardUuid);
    if (!group) groups.set(offer.cardUuid, group = { offers: [], wants: [] });
    group.offers.push(offer);
  }
  for (const want of to) {
    if (want.kind === "wanted") groups.get(want.cardUuid)?.wants.push(want);
  }
  const byId = (a: BinderItem, b: BinderItem) => a.id.localeCompare(b.id);
  const result: BinderItem[] = [];
  for (const { offers, wants } of groups.values()) {
    if (!wants.length) continue;
    if (offers.length === 1 && wants.length === 1) {
      const offer = offers[0], want = wants[0];
      if (binderItemsMatch(offer, want)) {
        const quantity = Math.min(offer.quantity - offer.reservedQuantity, want.quantity);
        if (quantity > 0) result.push({ ...offer, quantity, reservedQuantity: 0 });
      }
    } else {
      result.push(...matchPrintings(offers.sort(byId), wants.sort(byId)));
    }
  }
  return result.sort(byId);
}

function matchPrintings(offers: BinderItem[], wants: BinderItem[]) {
  const used = allocateCopies(offers.map(o => o.quantity - o.reservedQuantity), wants.map(w => w.quantity),
    (i, j) => binderItemsMatch(offers[i], wants[j]));
  return offers.flatMap((item, i) => used[i] ? [{ ...item, quantity: used[i], reservedQuantity: 0 }] : []);
}

function allocateCopies(left: number[], right: number[], compatible: (i: number, j: number) => boolean,
  order: "shortest" | "ordered" = "shortest") {
  const sink = left.length + right.length + 1;
  type Edge = { end: number; free: number; reverse: number };
  const graph = Array.from({ length: sink + 1 }, (): Edge[] => []);
  function connect(start: number, end: number, free: number) {
    const reverse = { end: start, free: 0, reverse: graph[start].length };
    graph[start].push({ end, free, reverse: graph[end].length });
    graph[end].push(reverse);
    return reverse;
  }
  const used = left.map((quantity, i) => connect(0, i + 1, quantity));
  right.forEach((quantity, j) => {
    const node = left.length + 1 + j;
    connect(node, sink, quantity);
    left.forEach((_, i) => {
      if (compatible(i, j)) connect(i + 1, node, quantity);
    });
  });
  // For fulfillment, exhaust each want (including reroutes) before allowing
  // a broader one to consume the same copies. Directory ranking stays unchanged.
  let source = 0;
  while (source < left.length) {
    const parent: (Edge | undefined)[] = [];
    const queue = [0];
    for (let i = 0; i < queue.length && !parent[sink]; i++) {
      const edges = queue[i] === 0 && order === "ordered" ? [graph[0][source]] : graph[queue[i]];
      for (const edge of edges) {
        if (!edge.end || parent[edge.end] || edge.free <= 0) continue;
        parent[edge.end] = graph[edge.end][edge.reverse];
        queue.push(edge.end);
      }
    }
    if (!parent[sink]) {
      if (order === "shortest") break;
      source++;
      continue;
    }
    const path: Edge[] = [];
    for (let n = sink; n; n = parent[n]!.end) path.push(parent[n]!);
    const forward = (edge: Edge) => graph[edge.end][edge.reverse];
    const amount = Math.min(...path.map(edge => forward(edge).free));
    for (const edge of path) {
      edge.free += amount;
      forward(edge).free -= amount;
    }
  }
  return used.map(edge => edge.free);
}
