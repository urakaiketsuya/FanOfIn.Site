export const decaySections = ["main", "material"] as const;
export type DecaySection = typeof decaySections[number];
export interface DecayRow {
  day: number;
  winRate: number;
  cards: Map<string, number>;
}
export const decayDay = (iso: string) => Math.floor(Date.parse(iso) / 86400000);
const round = (n: number) => Math.round(n * 10000) / 10000;

function sample() {
  return { n: 0, sum: 0, squares: 0, copies: 0 };
}
type Sample = ReturnType<typeof sample>;
function add(s: Sample, rate: number, copies: number) {
  s.n++;
  s.sum += rate;
  s.squares += rate * rate;
  s.copies += copies;
}
export function decayWindow(rows: DecayRow[]) {
  const total = sample();
  const cards = new Map<string, Sample>();
  for (const row of rows) {
    add(total, row.winRate, 0);
    for (const [name, copies] of row.cards) {
      const s = cards.get(name) ?? sample();
      add(s, row.winRate, copies);
      cards.set(name, s);
    }
  }
  return { total, cards };
}
type Window = ReturnType<typeof decayWindow>;
const comparisonWeight = (n: number) => n / (n + 10);

function adjusted(s: Sample, pooled: number, weight: number) {
  return pooled + weight * (s.sum / s.n - pooled);
}
function varianceOfMean(s: Sample) {
  // Regularize variance with two extreme observations for small/constant samples.
  return Math.max(0, s.squares + 1 - (s.sum + 1) ** 2 / (s.n + 2)) / ((s.n + 1) * s.n);
}
function snapshot(w: Window, name: string) {
  const a = w.cards.get(name) ?? sample();
  const b = { n: w.total.n - a.n, sum: w.total.sum - a.sum, squares: w.total.squares - a.squares, copies: 0 };
  const enough = w.total.n >= 30 && Math.min(a.n, b.n) >= 10;
  const weight = comparisonWeight(Math.min(a.n, b.n));
  const pooled = w.total.n ? w.total.sum / w.total.n : 0;
  return {
    count: a.n, usage: w.total.n ? round(a.n / w.total.n) : null,
    copies: a.n ? round(a.copies / a.n) : null,
    withCard: enough ? round(adjusted(a, pooled, weight)) : null,
    without: enough ? round(adjusted(b, pooled, weight)) : null,
    lift: enough ? round(weight * (a.sum / a.n - b.sum / b.n)) : null,
    margin: enough ? round(weight * 1.96 * Math.sqrt(varianceOfMean(a) + varianceOfMean(b))) : null,
  };
}
export function compareDecay(before: Window, after: Window, name: string) {
  const prior = snapshot(before, name);
  const recent = snapshot(after, name);
  if (before.total.n < 30 || after.total.n < 30 || prior.count < 5 || !prior.usage || recent.usage == null) return null;
  const decay = round(1 - (recent.count * before.total.n) / (prior.count * after.total.n));
  const decline = round(prior.usage - recent.usage);
  const { lift, margin } = recent;
  const change = lift != null && prior.lift != null ? round(lift - prior.lift) : null;
  const strong = lift != null && margin != null && Math.abs(lift) > margin;
  const stage = decay < 0 ? "Rising" : decay < .1 ? "Stable" : decay < .25 ? "Early decline" :
    decay < .5 ? "Declining" : decay < .75 ? "Heavy decay" : "Near abandonment";
  const improving = change != null && change > 0;
  let label: string = stage;
  if (strong && lift != null) {
    if (decay >= .1) label = lift < 0 ? (improving ? "Possible recovery" : "Potential liability")
      : (improving ? "Hidden gem" : "Overlooked performer");
    else if (decay < 0) label = lift < 0 ? "Potentially overplayed" : "Emerging staple";
    else if (lift > 0) label = "Proven staple";
  }
  const weight = strong && lift && margin != null ? 1 - margin / Math.abs(lift) : 0;
  const priority = decay >= .1 ? round(decay * Math.abs(lift ?? 0) * 100 * weight) : 0;
  return { name, prior, recent, decay, decline, change, stage, label, priority, strong };
}

export function decayHistory(windows: Window[], name: string) {
  return windows.map(w => {
    const s = snapshot(w, name);
    return [s.usage, s.copies, s.withCard, s.without, s.lift] as const;
  });
}
export function swapGroups(rows: DecayRow[], a: string, b: string) {
  const groups = [sample(), sample(), sample(), sample()];
  for (const row of rows) add(groups[Number(row.cards.has(a)) + 2 * Number(row.cards.has(b))], row.winRate, 0);
  const qualifying = groups.filter(g => g.n >= 10);
  const weight = qualifying.length ? comparisonWeight(Math.min(...qualifying.map(g => g.n))) : 0;
  const pooled = rows.length ? groups.reduce((sum, group) => sum + group.sum, 0) / rows.length : 0;
  return groups.map(g => ({ count: g.n, rate: g.n >= 10 ? round(adjusted(g, pooled, weight)) : null }));
}
export interface DecayEntry extends NonNullable<ReturnType<typeof compareDecay>> {
  section: DecaySection;
  history: ReturnType<typeof decayHistory>;
  replacement?: { name: string; rise: number; similarEffect: boolean; groups: ReturnType<typeof swapGroups> };
}
export interface DecayScope {
  key: string;
  title: string;
  prior: number;
  recent: number;
  entries: DecayEntry[];
}
export interface DecayData {
  generatedAt: string;
  through: string;
  periods: { seasons: string[]; sets: string[] }[];
  scopes: DecayScope[];
}
