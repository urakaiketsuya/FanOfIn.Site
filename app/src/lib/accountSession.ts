// A revision is local to this window. No user identity or credentials cross tabs.
const key = "fanofin:session-change";
let revision = 0;
let view = 0;
let owner: string | null | undefined;
const listeners = new Set<() => void>();

export const accountOwner = () => owner ?? undefined;
export const accountRevision = () => revision;
export const accountView = () => view;
export function subscribeAccount(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function invalidate(resetView = true) {
  revision++;
  if (resetView) view++;
  for (const listener of listeners) listener();
}

export function observeAccount(next: string | null, explicit = false) {
  const previous = owner;
  const switched = previous !== undefined && previous !== next;
  owner = next;
  if (!switched && !explicit) return;
  // Let the initiating sign-in form finish its redirect or token verification.
  // Other tabs must drop their old view even when this tab was signed out.
  invalidate(!explicit || next === null || (!!previous && previous !== next));
  try { localStorage.setItem(key, crypto.randomUUID()); } catch { /* Recheck on focus. */ }
}

export function watchAccount(check: () => Promise<unknown>) {
  const recheck = () => {
    if (owner !== undefined && navigator.onLine) void check().catch(() => {
      // A network failure is not evidence of sign-out.
    });
  };
  const storage = (event: StorageEvent) => {
    if (event.key !== key) return;
    owner = undefined;
    invalidate();
  };
  const restore = (event: PageTransitionEvent) => { if (event.persisted) recheck(); };
  window.addEventListener("storage", storage);
  window.addEventListener("focus", recheck);
  window.addEventListener("pageshow", restore);
  window.addEventListener("online", recheck);
  return () => {
    window.removeEventListener("storage", storage);
    window.removeEventListener("focus", recheck);
    window.removeEventListener("pageshow", restore);
    window.removeEventListener("online", recheck);
  };
}
