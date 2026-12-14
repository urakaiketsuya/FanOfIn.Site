import { CALCULATORS_ENABLED } from './archivedCalculators';

export interface Breadcrumb { to: string; label: string }
const links: Breadcrumb[] = [
  { to: '/cards', label: 'Browse Cards' },
  { to: '/cards/search-reference', label: 'Search Reference' },
  { to: '/cards/spoilers', label: 'Spoilers' },
  { to: '/cards/banlist', label: 'Banlist' },
  { to: '/cards/staples', label: 'Card Staples' },
  { to: '/cards/stats', label: 'Top Cards' },
  { to: '/cards/packages', label: 'Card Packages' },
  { to: '/card-discovery', label: 'Find New Cards' },
  { to: '/artists', label: 'Artists' },
  { to: '/champions', label: 'Champions' },
  { to: '/story', label: 'Story' },
  { to: '/archetypes', label: 'Archetypes' },
  { to: '/decks', label: 'Browse Decks' },
  { to: '/decks/edit', label: 'My Decks' },
  { to: '/decks/new', label: 'Create Deck' },
  { to: '/compare', label: 'Compare Decks' },
  { to: '/deck-analysis', label: 'Deck Report' },
  { to: '/deck-review', label: 'Improve Deck' },
  { to: '/pantheon/decks', label: 'Pantheon Decks' },
  { to: '/official-decks', label: 'Official Product Decks' },
  { to: '/metagame', label: 'Metagame' },
  { to: '/events', label: 'Browse Events' },
  { to: '/seasons', label: 'Seasons' },
  { to: '/players', label: 'Players' },
  { to: '/players?tab=judges', label: 'Judges' },
  { to: '/teams', label: 'Teams' },
  { to: '/timelines', label: 'Match Timelines' },
  { to: '/regions', label: 'Regional Analysis' },
  { to: '/stores', label: 'Store Locator' },
  { to: '/collection', label: 'My Collection' },
  { to: '/card-locations', label: 'Card Locations' },
  { to: '/looking-for', label: 'Trading Binder' },
  { to: '/products', label: 'Products' },
  { to: '/merchandise', label: 'Merchandise' },
  ...(CALCULATORS_ENABLED ? [{ to: '/combo-lab', label: 'Combo Lab' }] : []),
  { to: '/goldfish', label: 'Goldfish Test' },
  { to: '/life-tracker', label: 'Life Tracker' },
  { to: '/match-log', label: 'Match Log' },
  { to: '/account', label: 'Edit profile' },
  { to: '/settings', label: 'Settings' },
];
const pathname = (to: string) => to.split(/[?#]/)[0].replace(/\/+$/, '') || '/';

export function routeLabel(to: string): string {
  const path = pathname(to);
  return (links.find(link => link.to === to) ?? links.find(link => link.to === path))?.label
    ?? (path === '/' ? 'Home' : 'Details');
}
export function defaultBreadcrumbs(path: string): Breadcrumb[] {
  if (path === '/') return [];
  const parent = links.filter(link => !link.to.includes('?') && path.startsWith(`${link.to}/`)).sort((a, b) => b.to.length - a.to.length)[0];
  return [{ to: '/', label: 'Home' }, ...(parent ? [parent] : [])];
}
/** Keep the actual source URL, trim loops, and avoid turning primary navigation into a history log. */
export function nextBreadcrumbs(previous: Breadcrumb[], source: Breadcrumb, destination: string): Breadcrumb[] {
  const path = pathname(destination);
  const existing = previous.findIndex(crumb => pathname(crumb.to) === path);
  if (existing >= 0) return previous.slice(0, existing);
  if (links.some(link => pathname(link.to) === path) || path === '/') return defaultBreadcrumbs(path);
  const trail = [...previous.filter(crumb => pathname(crumb.to) !== pathname(source.to)), source];
  return trail.length > 4 ? [trail[0], ...trail.slice(-3)] : trail;
}

export function ancestorBreadcrumbs(trail: Breadcrumb[], currentPath: string): Breadcrumb[] {
  return trail.filter(crumb => pathname(crumb.to) !== pathname(currentPath));
}
