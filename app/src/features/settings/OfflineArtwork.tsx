import { useEffect, useState } from "react";
import Button from "../../components/ui/Button";
import Section from "../../components/ui/Section";
import { artworkCache } from "../../lib/artworkCache";

const MiB = 1024 * 1024;

async function usage() {
  if (!await caches.has(artworkCache.name)) return 0;
  const cache = await caches.open(artworkCache.name);
  const keys = await cache.keys();
  return keys.reduce((sum, key) => sum + Number(key.headers.get(artworkCache.bytesHeader)), 0);
}

export default function OfflineArtwork() {
  const [bytes, setBytes] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void usage().then(value => { if (active) setBytes(value); })
      .catch(() => { if (active) setError("Artwork storage unavailable."); });
    return () => { active = false; };
  }, []);

  async function clear() {
    setBusy(true);
    setError("");
    try {
      await caches.delete(artworkCache.name);
      setBytes(0);
    } catch {
      setError("Could not clear artwork. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return <Section className="mt-6" title="Offline artwork" heading="compact">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="text-sm tabular-nums">{bytes === undefined ? (error ? "" : "Checking storage…")
        : bytes === 0 ? "No artwork saved" : `${Math.ceil(bytes * 10 / MiB) / 10} of ${artworkCache.maxBytes / MiB} MiB used`}</p>
      <Button disabled={!bytes || busy} onClick={clear}>{busy ? "Clearing…" : "Clear artwork"}</Button>
    </div>
    {error && <p role="alert" className="mt-2 text-sm text-ctp-red">{error}</p>}
  </Section>;
}
