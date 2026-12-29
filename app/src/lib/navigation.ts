import { CALCULATORS_ENABLED } from "./archivedCalculators";

export interface NavLinkItem { to: string; label: string }
export interface NavGroup { kind: "group"; label: string; paths: string[]; links: NavLinkItem[] }
interface NavFlatLink { kind: "link"; to: string; label: string }
export type NavEntry = NavGroup | NavFlatLink;

export const NAV_ENTRIES: NavEntry[] = [
  {
    kind: "group", label: "Cards",
    paths: ["/cards", "/champions", "/artists", "/card-discovery"],
    links: [
      { to: "/cards", label: "Browse Cards" },
      { to: "/champions", label: "Champions" },
      { to: "/cards/promos", label: "Promo Cards" },
      { to: "/cards/spoilers", label: "Spoilers" },
      { to: "/card-discovery", label: "Find New Cards" },
      { to: "/artists", label: "Artists" },
      { to: "/cards/search-reference", label: "Search Reference" },
      { to: "/cards/banlist", label: "Banlist" },
      { to: "/cards/staples", label: "Card Staples" },
      { to: "/cards/stats", label: "Top Cards" },
      { to: "/cards/packages", label: "Card Packages" },
    ],
  },
  {
    kind: "group", label: "Decks",
    paths: ["/decks", "/archetypes", "/pantheon/decks", "/official-decks", "/compare", "/deck-builder", "/deck-analysis", "/deck-review"],
    links: [
      { to: "/decks", label: "Browse Decks" },
      { to: "/decks/edit", label: "My Decks" },
      { to: "/decks/new", label: "Create Deck" },
      { to: "/archetypes", label: "Archetypes" },
      { to: "/pantheon/decks", label: "Pantheon Decks" },
      { to: "/official-decks", label: "Official Product Decks" },
      { to: "/compare", label: "Compare Decks" },
      { to: "/deck-analysis", label: "Deck Report" },
      { to: "/deck-review", label: "Improve Deck" },
    ],
  },
  {
    kind: "group", label: "Competition",
    paths: ["/metagame", "/events", "/seasons", "/players", "/teams", "/timelines", "/regions", "/stores"],
    links: [
      { to: "/events", label: "Browse Events" },
      { to: "/events/upcoming", label: "Upcoming Events" },
      { to: "/metagame", label: "Metagame" },
      { to: "/players", label: "Players" },
      { to: "/seasons", label: "Seasons" },
      { to: "/players?tab=judges", label: "Judges" },
      { to: "/teams", label: "Teams" },
      { to: "/timelines", label: "Match Timelines" },
      { to: "/regions", label: "Regional Analysis" },
      { to: "/stores", label: "Store Locator" },
    ],
  },
  {
    kind: "group", label: "Collection",
    paths: ["/collection", "/card-locations", "/looking-for", "/trade/events", "/products", "/merchandise", "/packs"],
    links: [
      { to: "/collection", label: "My Collection" },
      { to: "/looking-for", label: "Trading Binder" },
      { to: "/card-locations", label: "Card Locations" },
      { to: "/products", label: "Products" },
      { to: "/merchandise", label: "Merchandise" },
    ],
  },
  {
    kind: "group", label: "Play",
    paths: ["/combo-lab", "/combos", "/goldfish", "/life-tracker", "/match-log"],
    links: [
      { to: "/life-tracker", label: "Life Tracker" },
      { to: "/goldfish", label: "Goldfish Test" },
      { to: "/match-log", label: "Match Log" },
      ...(CALCULATORS_ENABLED ? [{ to: "/combo-lab", label: "Combo Lab" }] : []),
    ],
  },
  { kind: "link", to: "/story", label: "Story" },
  { kind: "link", to: "/community", label: "Community" },
];

export const ACCOUNT_NAV: NavGroup = {
  kind: "group", label: "Account",
  paths: ["/account", "/settings"],
  links: [
    { to: "/account", label: "Edit profile" },
    { to: "/settings", label: "Settings" },
  ],
};

export const MOBILE_NAV_ENTRIES = [...NAV_ENTRIES, ACCOUNT_NAV];
export const navigationLinks = MOBILE_NAV_ENTRIES.flatMap(entry => entry.kind === "group" ? entry.links : [entry]);

const matchesPath = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);

export function entryIsActive(entry: NavEntry, pathname: string) {
  return entry.kind === "link" ? matchesPath(pathname, entry.to) : entry.paths.some(path => matchesPath(pathname, path));
}

/** Query-specific siblings take precedence; unrelated browse filters retain the parent link. */
export function linkIsActive(pathname: string, search: string, to: string) {
  const target = new URL(to, "https://navigation.local");
  if (pathname !== target.pathname) return false;
  const current = new URLSearchParams(search);
  const queryMatches = (url: URL) => Array.from(url.searchParams).every(([key, value]) => current.get(key) === value);
  if (target.search) return queryMatches(target);
  return !navigationLinks.some(link => {
    const sibling = new URL(link.to, target.origin);
    return sibling.pathname === pathname && !!sibling.search && queryMatches(sibling);
  });
}
