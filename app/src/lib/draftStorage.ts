// Legacy drafts have no trustworthy owner. Never claim them on sign-in.
export function draftStorageKey(kind: "new-deck" | "quick-buy", owner: string | null) {
  return `fanofin:${kind}:v2:${owner === null ? "guest" : "user:" + owner}`;
}
