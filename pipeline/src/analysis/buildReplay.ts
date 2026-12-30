import { similarity, completeGroups, type computeConsolidation } from "./consolidation.js";
import { criteria } from "./seasonalStaples.js";

export type Report = ReturnType<typeof computeConsolidation>;
type Pair = Report["pairs"][number];
export type Row = {
  id: string; day: string; season: number; player: number; event: number;
  main: Map<number,number>; present: Set<number>;
};
type Card = { name: string; release: string | null };

// Reviewed hypotheses, applied across champions. No build identifiers or outcomes here.
export const packages = [
  ["Spirit Blade: Ensoul", "Votive Runeblade"],
  ["Scout the Land", "Rictus Tiding"],
  ["Fabled Ruby Fatestone", "Rally the Peasants"],
  ["Backup Charger", "Turbo Charge"],
  ["Spirit Blade: Ascension", "Prismatic Edge"],
  ["The Looking Glass", "Inert Sword"],
  ["Sun Ce, Weaponsmaster", "Huaji of Heaven's Rise"],
  ["Overlord Mk III", "Manufacture Cell"],
  ["Mercurial Heart", "Manufacture Cell"],
  ["Rile the Abyss", "Liminal Guide", "Undying Dreams"],
  ["Arthur, Young Heir", "Red Hare, Unrivaled Stallion"],
  ["Captivating Cutthroat", "Lurking Assailant"],
  ["Auspicious Manifestation", "Beseech the Winds"],
  ["Fluffy Shopkeep", "Business Card"],
  ["Advent of the Stormcaller", "Shattering Discharge"],
  ["Limitless Defiance", "Regal Inquisition"],
  ["Library Witch", "Grim Pastiche"],
  ["Flamme Sorcel", "Rictus Tiding"],
  ["Heavy Swing", "Angel Attendant"],
];
export const rules = { gap: 0.50, minRate: 0.55, minShare: 0.25, minSide: 20 };

// Functional overlap only. The two printings remain different cards.
const replacements = [["Baby Green Slime", "Aella, Zephyr's Hand"]];
const payoffCards = new Set(["Overlord Mk III", "Spirit Blade: Ensoul"]);
const swordPlans = ["Spirit Blade: Ensoul", "Spirit Blade: Ascension"];

export function availableCopies(rows: Row[], cards: Card[]) {
  const totals = new Map<number,number>(), eligible = new Map<string,number>();
  for (const r of rows) for (const [i,q] of r.main) {
    if (r.day >= (cards[i].release ?? "")) totals.set(i,(totals.get(i) ?? 0) + q);
  }
  for (const [i,n] of totals) {
    const day = cards[i].release ?? "";
    if (!eligible.has(day)) eligible.set(day,rows.filter(r => r.day >= day).length);
    totals.set(i,n / eligible.get(day)!);
  }
  return totals;
}

function supported(rows: Row[]) {
  return rows.length >= criteria.minDecks && new Set(rows.map(r => r.player)).size >= criteria.minPlayers &&
    new Set(rows.map(r => r.event)).size >= criteria.minEvents;
}
function contains(r: Row, ids: number[]) { return ids.every(i => r.present.has(i)); }

export function contrast(a: Row[], b: Row[], ids: number[], release: string) {
  const gaps = [];
  for (const season of new Set(a.map(r => r.season))) {
    const [x,y] = [a,b].map(rows => rows.filter(r => r.season === season && r.day >= release));
    if (!supported(x) || !supported(y)) continue;
    const left = x.filter(r => contains(r,ids)).length / x.length;
    const right = y.filter(r => contains(r,ids)).length / y.length;
    if (Math.max(left,right) >= rules.minRate && Math.abs(left-right) >= rules.gap)
      gaps.push({ season, left, right, nLeft: x.length, nRight: y.length });
  }
  return gaps;
}

function rate(rows: Row[], ids: number[]) {
  return rows.filter(r => contains(r,ids)).length / rows.length;
}

// Only compare seasons played by both sides. Pool sparse follow-up seasons
// but never let a single later tournament erase a previously supported gap.
export function followUp(a: Row[], b: Row[], ids: number[], after: number, release: string) {
  const seasons = [...new Set(a.map(r => r.season))].filter(s => s > after &&
    [a,b].every(rows => rows.filter(r => r.day >= release && r.season === s).length >= 5)).sort((x,y) => x-y);
  const [x,y] = [a,b].map(rows => rows.filter(r => seasons.includes(r.season) && r.day >= release));
  if (seasons.length < 2 || !supported(x) || !supported(y)) return null;
  const left = rate(x,ids), right = rate(y,ids);
  const converged = Math.abs(left-right) <= 0.20 && seasons.every(season => {
    const [u,v] = [x,y].map(r => rate(r.filter(l => l.season === season),ids));
    return Math.abs(u-v) <= 0.25;
  });
  return { seasons, left, right, nLeft:x.length, nRight:y.length, converged };
}

export function replacementSeason(a: Row[], b: Row[], old: number, next: number, release: string) {
  for (const season of [...new Set(a.map(r => r.season))].sort((x,y) => y-x)) {
    const before = a.filter(r => r.season === season-1);
    const [now,peer] = [a,b].map(rows => rows.filter(r => r.season === season && r.day >= release));
    if (![before,now,peer].every(supported)) continue;
    if (rate(before,[old]) >= 0.75 && rate(before,[next]) <= 0.25 &&
        [now,peer].every(r => rate(r,[old]) <= 0.25 && rate(r,[next]) >= 0.60)) return season;
  }
  return null;
}

type Package = { names:string[]; ids:number[]; release:string };

// Competing positive signatures can coexist within one build. Do not infer
// membership from absence when either both signatures or neither are present.
export function redistribute(source: Row[], anchor: Row[], own: Package, other: Package) {
  const day = own.release > other.release ? own.release : other.release;
  const pool = anchor.filter(r => r.day >= day);
  if (!supported(pool) || rate(pool,other.ids) < 0.8 || rate(pool,own.ids) > 0.1) return null;
  const seasons = new Set(pool.map(r => r.season));
  const votes = source.map(r => {
    const a = contains(r,own.ids), b = contains(r,other.ids);
    const action = r.day < day ? "unavailable" : a && b ? "hybrid" : a ? "retain" :
      !b ? "neither" : seasons.has(r.season) ? "move" : "unsupported";
    return {deck:r.id,action};
  });
  const count = (action:string) => votes.filter(v => v.action === action).length;
  const retain = count("retain"), move = count("move");
  if (Math.min(retain,move) < Math.max(rules.minSide,source.length*rules.minShare)) return null;
  return {votes,retain,move,hybrid:count("hybrid"),neither:count("neither"),held:source.length-retain-move};
}

// Only split a smaller third build when the two anchors separate in the same
// season and the third has substantial membership on BOTH sides of the package.
export function partition(rows: Row[], ids: number[], gaps: ReturnType<typeof contrast>, left: string, right: string) {
  const votes = rows.map(row => {
    const gap = gaps.find(g => g.season === row.season);
    return { deck: row.id, target: gap ? (contains(row,ids) === (gap.left > gap.right) ? left : right) : null };
  });
  const minimum = Math.max(rules.minSide, rows.length * rules.minShare);
  return [left,right].every(id => votes.filter(v => v.target === id).length >= minimum) ? votes : null;
}

export function replay(report: Report, rows: Map<string,Row[]>, cards: Card[], staples: Map<string,Set<number>>) {
  const index = new Map(cards.map((c,i) => [c.name,i]));
  const tests = packages.map(names => {
    const ids = names.map(n => {
      const id = index.get(n);
      if (id === undefined) throw new Error("Missing package card " + n);
      return id;
    });
    return { names, ids, release: ids.map(i => cards[i].release ?? "").sort().at(-1)! };
  });
  const profiles = new Map([...rows].map(([id,r]) => [id, {
    counts: availableCopies(r,cards), last: r.map(x => x.day).sort().at(-1) ?? "",
  }]));
  function score(p: Pair, roles: { old:number; next:number }[] = []) {
    const {left,right} = p;
    const a = profiles.get(left)!, b = profiles.get(right)!;
    const end = a.last < b.last ? a.last : b.last;
    const shared = (m: Map<number,number>) => new Map([...m].filter(([i]) => (cards[i].release ?? "") <= end));
    const x = shared(a.counts), y = shared(b.counts);
    const broad = new Set([...staples.get(left)!,...staples.get(right)!]);
    for (const {old,next} of roles) {
      for (const m of [x,y]) {
        m.set(next,(m.get(old) ?? 0)+(m.get(next) ?? 0));
        m.delete(old);
      }
      if (broad.has(old)) broad.add(next);
    }
    return similarity(x,y,broad);
  }
  const pairs = report.pairs.map(p => {
    const {left,right} = p, initial = score(p);
    const candidate = p.decision === "merge" || p.decision === "succession";
    const eligible = candidate || (p.decision === "review" && p.cores.length > 0 &&
      ((p.sharedEvents && p.contemporary.length > 0) ||
       (p.peaks[0] !== p.peaks[1] && p.overlap < report.rules.successionOverlap)));
    const x = rows.get(left)!, y = rows.get(right)!;
    const roles = eligible ? replacements.flatMap(([from,to]) => {
      const old = index.get(from), next = index.get(to);
      if (old === undefined || next === undefined) return [];
      const release = cards[next].release ?? "";
      const season = replacementSeason(x,y,old,next,release) ?? replacementSeason(y,x,old,next,release);
      return season === null ? [] : [{from,to,old,next,season}];
    }) : [];
    const adjusted = roles.length ? score(p,roles) : initial;
    const evidence = eligible ? tests.flatMap(test => {
      const gaps = contrast(x,y,test.ids,test.release);
      // A dedicated payoff can be uncommon but almost exclusive to one build.
      // Require corroboration by its enabler in the same lists.
      if (!gaps.length && payoffCards.has(test.names[0])) {
        for (const season of p.contemporary) {
          const [u,v] = [x,y].map(rs => rs.filter(r => r.day >= test.release && r.season === season));
          if (!supported(u) || !supported(v)) continue;
          const l = rate(u,test.ids), r = rate(v,test.ids);
          if (Math.max(l,r) >= 0.25 && Math.min(l,r) <= 0.05)
            gaps.push({season,left:l,right:r,nLeft:u.length,nRight:v.length});
        }
      }
      if (!gaps.length) return [];
      const later = followUp(x,y,test.ids,Math.max(...gaps.map(g => g.season)),test.release);
      return [{...test,gaps,later}];
    }) : [];
    const signals = evidence.filter(e => !e.later?.converged);
    const decision = !eligible ? p.decision : signals.length ? "separate" :
      adjusted < report.rules.minSimilarity ? "below" : !p.contemporary.length ? "hold" : "combine";
    return {left,right,initial,adjusted,previousScore:p.adjusted,prior:p.decision,decision,signals,roles,
      converged:evidence.filter(e => e.later?.converged)};
  });

  // Keep the original complete-link groups as review boundaries. Flag new
  // cross-group neighbors separately so they cannot silently absorb a build.
  const outside = pairs.filter(p => p.decision === "combine" &&
    !report.groups.some(g => g.includes(p.left) && g.includes(p.right)));
  const groups = report.groups.map(group => {
    const edges = pairs.filter(p => group.includes(p.left) && group.includes(p.right));
    const splits: {
      source: string; left: string; right: string; names: string[];
      assignments: {deck:string; target:string | null}[]; held: number;
    }[] = [];
    for (const source of group) {
      const lists = rows.get(source)!;
      const options = edges.flatMap(({left,right,signals}) => {
        if (Math.min(rows.get(left)!.length,rows.get(right)!.length) <= lists.length) return [];
        if (![left,right].every(id => edges.some(e => e.decision === "combine" &&
          [e.left,e.right].includes(id) && [e.left,e.right].includes(source)))) return [];
        return signals.flatMap(({names,ids,gaps,release}) => {
          const votes = partition(lists.filter(r => r.day >= release),ids,gaps,left,right);
          if (!votes) return [];
          const assignments = votes.filter(v => v.target);
          return [{source,left,right,names,assignments,held:lists.length-assignments.length}];
        });
      });
      if (options.length === 1) splits.push(options[0]);
    }
    const moves = edges.flatMap(e => {
      if (e.decision !== "separate" || !swordPlans.every(n => e.signals.some(t => t.names[0] === n))) return [];
      return [e.left,e.right].flatMap(source => {
        const target = source === e.left ? e.right : e.left;
        const [own,other] = swordPlans.map(n => tests.find(t => t.names[0] === n)!);
        const result = redistribute(rows.get(source)!,rows.get(target)!,own,other);
        return result ? [{source,target,own:own.names,other:other.names,...result}] : [];
      });
    });
    const merges = completeGroups(edges.filter(e => e.decision === "combine" &&
      !splits.some(s => [e.left,e.right].includes(s.source)) &&
      !moves.some(m => [m.source,m.target].some(id => [e.left,e.right].includes(id)))));
    return {group,edges,merges,splits,moves};
  });
  return {pairs,groups,outside};
}
