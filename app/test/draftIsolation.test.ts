import assert from "node:assert/strict";
import test from "node:test";
import { newDeckDraftKey, readNewDeckDraft } from "../src/features/account/newDeckDraft";
import { addPackageToNewDeckDraft } from "../src/features/account/packageDraft";
import { readShoppingDraft, shoppingDraftKey } from "../src/features/collection/shoppingDraft";

test("guest, account and legacy drafts stay separate across writes and removal", () => {
  const prior = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const data = new Map<string, string>();
  const storage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  };
  try {
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storage });
    const owners = [null, "guest", "alice"];
    const lines = [{ name: "Abiding Figures", section: "main" as const, quantity: 1 }];
    const shopping = (quantity: number) => ({ card: { name: "Abiding Figures", quantity } });
    storage.setItem("fanofin.quick-buy.v1", JSON.stringify(shopping(9)));
    storage.setItem("fanofin:new-deck-draft:v1", JSON.stringify({
      sourceId: "old", title: "Legacy", deckText: "1 Abiding Figures", maybeboardText: "", format: "STANDARD",
    }));
    for (const [i, owner] of owners.entries()) {
      assert.equal(readNewDeckDraft(storage, owner), null);
      assert.deepEqual(readShoppingDraft(owner), {});
      assert.ok(addPackageToNewDeckDraft(lines, "Draft " + i, owner));
      storage.setItem(shoppingDraftKey(owner), JSON.stringify(shopping(i + 1)));
    }
    storage.removeItem(newDeckDraftKey("guest"));
    storage.removeItem(shoppingDraftKey("guest"));
    for (const [i, owner] of owners.entries()) {
      assert.equal(readNewDeckDraft(storage, owner)?.title, i === 1 ? undefined : "Draft " + i);
      assert.deepEqual(readShoppingDraft(owner), i === 1 ? {} : shopping(i + 1));
    }
  } finally {
    if (prior) Object.defineProperty(globalThis, "localStorage", prior);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
