// First-party, Chicago-only attribution. Never include an account, listing or binder id.
const storageKey = "chicago-directory-window";
const day = 86400000;

export function eligibleBrowser(browser: Navigator, query: string) {
  return !browser.webdriver && browser.doNotTrack !== "1" &&
    !(browser as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl &&
    !/bot|crawler|spider|headless|playwright|puppeteer|lighthouse|monitor|synthetic|preview|prerender|slurp/i.test(browser.userAgent) &&
    !new URLSearchParams(query).has("monitor");
}

function visit(create = false) {
  try {
    if (!import.meta.env.PROD || !eligibleBrowser(navigator, location.search)) return;
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const [id, expiry] = saved.split(":");
      if (id && Number(expiry) > Date.now()) return id;
      localStorage.removeItem(storageKey);
    }
    if (create) {
      const id = crypto.randomUUID();
      localStorage.setItem(storageKey, id + ":" + (Date.now() + day));
      return id;
    }
  } catch { /* Disabled storage must not interrupt trading. */ }
}

export function chicagoAttribution() {
  return { chicagoVisit: visit() };
}

type Send = (stage: "visit" | "start", id: string) => Promise<unknown>;
let pending = Promise.resolve();
let reported = "";
export function observeChicago(signedIn: boolean, send: Send) {
  const events = ["pointerdown", "keydown", "wheel", "click"];
  function stop() {
    for (const type of events) document.removeEventListener(type, interact, true);
  }
  function interact(event: Event) {
    if (!event.isTrusted || document.hidden) return;
    const id = visit(true);
    if (!id) return;
    const marker = id + ":" + signedIn;
    if (reported === marker) return;
    reported = marker;
    pending = pending.then(() => send("visit", id)).then(() => {}, () => { reported = ""; });
  }
  for (const type of events) document.addEventListener(type, interact, { capture: true, passive: true });
  return stop;
}

export function startChicago(send: Send) {
  const id = visit();
  if (id) pending = pending.then(() => send("start", id)).then(() => {}, () => {});
}
