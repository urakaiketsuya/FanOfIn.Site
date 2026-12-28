import type { ShoppingChoice } from "./collectionShopping";
import { draftStorageKey } from "../../lib/draftStorage";
export const shoppingDraftKey = (owner: string | null) => draftStorageKey("quick-buy", owner);
export function readShoppingDraft(owner: string | null): Record<string, ShoppingChoice> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(shoppingDraftKey(owner)) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, ShoppingChoice] => {
      const choice = entry[1];
      return !!choice && typeof choice === "object" && typeof choice.name === "string" && choice.name.length > 0 && choice.name.length <= 300 && Number.isInteger(choice.quantity) && choice.quantity > 0 && choice.quantity <= 99;
    }));
  } catch { return {}; }
}
