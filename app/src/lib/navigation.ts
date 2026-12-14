import { DISCORD_INVITE_URL } from "./communityLinks";

export interface NavEntry {
  label: string;
  to: string;
  relatedPaths?: string[];
  external?: boolean;
  icon?: "discord";
}

export const NAV_ENTRIES: NavEntry[] = [
  { label: "Cards", to: "/cards", relatedPaths: ["/artists", "/card-discovery"] },
  { to: "/champions", label: "Champions" },
  { to: "/story", label: "Story" },
  { to: "/archetypes", label: "Archetypes" },
  { label: "Decks", to: "/decks", relatedPaths: ["/pantheon/decks", "/official-decks", "/compare", "/deck-builder", "/deck-analysis", "/deck-review"] },
  { label: "Competition", to: "/metagame", relatedPaths: ["/events", "/seasons", "/players", "/teams", "/timelines", "/regions", "/stores"] },
  { label: "Collection", to: "/collection", relatedPaths: ["/card-locations", "/looking-for", "/products", "/merchandise", "/packs"] },
  { label: "Tools", to: "/goldfish", relatedPaths: ["/combo-lab", "/combos", "/life-tracker", "/match-log"] },
  { label: "Account", to: "/account", relatedPaths: ["/settings"] },
  { to: DISCORD_INVITE_URL, label: "Join Discord", external: true, icon: "discord" },
];

const matchesPath = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

export function entryIsActive(entry: NavEntry, pathname: string) {
  return matchesPath(pathname, entry.to) || !!entry.relatedPaths?.some(path => matchesPath(pathname, path));
}
