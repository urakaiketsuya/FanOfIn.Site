import { useEffect, useState } from "react";
import { SECRET_CHAMPION_SOCIAL } from "@gatcg/shared";
import { Link } from "react-router-dom";
import { gatcgApi } from "../lib/api/client";

declare const __WORDMARK_CHAMPIONS__: Record<string, string>;

const portraits = {
  ...__WORDMARK_CHAMPIONS__,
  ...Object.fromEntries(Object.entries(SECRET_CHAMPION_SOCIAL).map(([name, card]) => [name, card.path])),
};
const roster = Object.keys(portraits).sort();
const localPortraits = new Set(["Rai", "Diana", "Silvie", "Alice"]);
const storageKey = "fanofin:wordmark-portrait";

function choosePortrait() {
  try {
    const saved = sessionStorage.getItem(storageKey);
    if (saved && Object.hasOwn(portraits, saved)) return saved;
  } catch {
    // Browser storage can be disabled.
  }
  return roster[Math.floor(Math.random() * roster.length)];
}

export default function WordmarkHomeLink() {
  const [champion] = useState(choosePortrait);
  const [artUnavailable, setArtUnavailable] = useState(false);
  const local = localPortraits.has(champion);
  const art = local ? `/images/wordmark/${champion.toLowerCase()}.webp`
    : portraits[champion] ? gatcgApi.imageUrl(portraits[champion]) : undefined;

  useEffect(() => {
    try {
      sessionStorage.setItem(storageKey, champion);
    } catch {
      // The current selection still persists during navigation.
    }
  }, [champion]);

  return (
    <Link to="/" className="flex min-h-control shrink-0 items-center gap-2 rounded font-semibold tracking-tight text-ctp-blue">
      <span aria-hidden="true" className="relative grid size-7 shrink-0 place-items-center overflow-hidden rounded-full border border-ctp-surface2 bg-ctp-surface0 text-[10px] xl:size-8">
        {art && !artUnavailable
          ? <img src={art} alt="" onError={() => setArtUnavailable(true)}
            className={local ? "size-full object-cover" : "absolute start-[-80%] top-[-35%] w-[260%] max-w-none"} />
          : champion.split(/\s+/).slice(0, 2).map(word => word[0]).join("")}
      </span>
      Fan of Insight
    </Link>
  );
}
