import { installPublishedCards } from "./installPublishedCards";

async function runWorker(expected?: string) {
  const worker = new Worker(new URL("./catalog.worker.ts", import.meta.url), { type: "module" });
  try {
    await new Promise<void>((resolve, reject) => {
      worker.onmessage = event => event.data === "done" ? resolve() : reject();
      worker.onerror = event => {
        event.preventDefault();
        reject();
      };
      worker.onmessageerror = () => reject();
      worker.postMessage(expected);
    });
  } finally {
    worker.terminate();
  }
}

export async function refreshCatalog(expected?: string) {
  if (typeof Worker !== "undefined" && typeof BroadcastChannel !== "undefined") {
    try {
      await runWorker(expected);
      return;
    } catch {
      // A blocked worker or unavailable worker storage can still work on the page.
    }
  }
  await installPublishedCards(expected);
}
