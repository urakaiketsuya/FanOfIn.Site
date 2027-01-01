import { collectionEntryKey } from "./collection-types.js";
import type { BinderItem } from './trade-types.js';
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

/** Only the want can relax a preference. Alternative printings never relax finish, condition or language. */
export function binderItemsMatch(available: BinderItem, wanted: BinderItem): boolean {
  return available.kind === "available" && wanted.kind === "wanted"
    && available.cardUuid === wanted.cardUuid && available.quantity > available.reservedQuantity
    && (wanted.condition === "Any" || available.condition === wanted.condition)
    && (wanted.language === "Any" || available.language === wanted.language)
    && ((wanted.finish ?? "unspecified") === "unspecified" || available.finish === wanted.finish)
    && (!wanted.editionUuid || wanted.acceptsAlternatives || available.editionUuid === wanted.editionUuid);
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
  const sink = offers.length + wants.length + 1;
  type Edge = { end: number; free: number; reverse: number };
  const graph = Array.from({ length: sink + 1 }, (): Edge[] => []);
  function connect(start: number, end: number, free: number) {
    const reverse = { end: start, free: 0, reverse: graph[start].length };
    graph[start].push({ end, free, reverse: graph[end].length });
    graph[end].push(reverse);
    return reverse;
  }
  const used = offers.map((offer, i) => connect(0, i + 1, offer.quantity - offer.reservedQuantity));
  wants.forEach((want, j) => {
    const node = offers.length + 1 + j;
    connect(node, sink, want.quantity);
    offers.forEach((offer, i) => {
      if (binderItemsMatch(offer, want)) connect(i + 1, node, want.quantity);
    });
  });
  for (;;) {
    const parent: (Edge | undefined)[] = [];
    const queue = [0];
    for (let i = 0; i < queue.length && !parent[sink]; i++) {
      for (const edge of graph[queue[i]]) {
        if (!edge.end || parent[edge.end] || edge.free <= 0) continue;
        parent[edge.end] = graph[edge.end][edge.reverse];
        queue.push(edge.end);
      }
    }
    if (!parent[sink]) break;
    const path: Edge[] = [];
    for (let n = sink; n; n = parent[n]!.end) path.push(parent[n]!);
    const forward = (edge: Edge) => graph[edge.end][edge.reverse];
    const amount = Math.min(...path.map(edge => forward(edge).free));
    for (const edge of path) {
      edge.free += amount;
      forward(edge).free -= amount;
    }
  }
  return offers.flatMap((item, i) => used[i].free ? [{ ...item, quantity: used[i].free, reservedQuantity: 0 }] : []);
}
