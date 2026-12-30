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
  function score(p: Pair) {
    const {left,right} = p;
    const a = profiles.get(left)!, b = profiles.get(right)!;
    const end = a.last < b.last ? a.last : b.last;
    const shared = (m: Map<number,number>) => new Map([...m].filter(([i]) => (cards[i].release ?? "") <= end));
    return similarity(shared(a.counts),shared(b.counts),new Set([...staples.get(left)!,...staples.get(right)!]));
  }
  const pairs = report.pairs.map(p => {
    const {left,right} = p, adjusted = score(p);
    const candidate = p.decision === "merge" || p.decision === "succession";
    const eligible = candidate || (p.decision === "review" && p.cores.length > 0 &&
      ((p.sharedEvents && p.contemporary.length > 0) ||
       (p.peaks[0] !== p.peaks[1] && p.overlap < report.rules.successionOverlap)));
    const signals = eligible ? tests.flatMap(test => {
      const gaps = contrast(rows.get(left)!,rows.get(right)!,test.ids,test.release);
      return gaps.length ? [{...test,gaps}] : [];
    }) : [];
    const decision = !eligible ? p.decision : signals.length ? "separate" :
      adjusted < report.rules.minSimilarity ? "below" : !p.contemporary.length ? "hold" : "combine";
    return {left,right,adjusted,previousScore:p.adjusted,prior:p.decision,decision,signals};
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
    const merges = completeGroups(edges.filter(e => e.decision === "combine" &&
      !splits.some(s => [e.left,e.right].includes(s.source))));
    return {group,edges,merges,splits};
  });
  return {pairs,groups,outside};
}
