import { installPublishedCards } from "./installPublishedCards";

// Dexie broadcasts the committed changes to active live queries. Only the
// completion signal crosses this port, never the decoded catalog.
self.onmessage = async ({ data }: MessageEvent<string | undefined>) => {
  try {
    await installPublishedCards(data, "worker");
    self.postMessage("done");
  } catch {
    self.postMessage("failed");
  }
};
