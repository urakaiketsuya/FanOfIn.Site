// Rolling-origin test. Avoid today's archetype assignments, card legality and player ratings:
// all three can contain information that wasn't available on the prediction date.
import { readFile } from "node:fs/promises";
import { compareDecay, decayDay, decayWindow, decodeCardLines, type DeckCardIndexData, type DeckSightingsData, type DecayRow } from "@gatcg/shared";

interface Row extends DecayRow { champion: string; player: number; matches: number }
interface Example { x: number[]; y: number; n: number }
function examples(rows: Row[], end: number) {
  const history = rows.filter(r => r.day <= end && r.day > end - 180);
  const next = rows.filter(r => r.day > end && r.day <= end + 90);
  const players = new Map<number, number[]>();
  const groups = new Map<string, Row[]>();
  for (const row of history) {
    const rates = players.get(row.player) ?? [];
    rates.push(row.winRate);
    players.set(row.player, rates);
    const group = groups.get(row.champion) ?? [];
    group.push(row);
    groups.set(row.champion, group);
  }
  const mean = (rates: number[]) => rates.reduce((sum,v) => sum + v - .5, 0) / (rates.length + 10);
  const result: Example[] = [];
  for (const [champion, group] of groups) {
    const before = decayWindow(group.filter(r => r.day <= end - 90));
    const recent = decayWindow(group.filter(r => r.day > end - 90));
    if (Math.min(before.total.n,recent.total.n) < 30) continue;
    const lastMonth = decayWindow(group.filter(r => r.day > end - 30));
    const precedingMonth = decayWindow(group.filter(r => r.day > end - 60 && r.day <= end - 30));
    const signals = new Map([...before.cards.keys()].map(name => [name,compareDecay(before,recent,name)]));
    const baseline = mean(group.map(r=>r.winRate));
    for (const row of next) {
      if (row.champion !== champion) continue;
      const cards = [...row.cards.keys()].map(name=>signals.get(name)).filter(s=>s != null).filter(s=>s.recent.lift != null);
      const avg = (values: number[]) => values.reduce((a,b)=>a+b,0)/Math.max(1,values.length);
      const lift = avg(cards.map(s=>s.recent.lift!));
      const decay = avg(cards.map(s=>Math.max(0,s.decay)));
      const interaction = avg(cards.map(s=>Math.max(0,s.decay)*s.recent.lift!));
      const change = avg(cards.map(s=>s.change ?? 0));
      const velocity = Math.min(lastMonth.total.n, precedingMonth.total.n) >= 10
        ? avg(cards.map(s => (precedingMonth.cards.get(s.name)?.n ?? 0) / precedingMonth.total.n
            - (lastMonth.cards.get(s.name)?.n ?? 0) / lastMonth.total.n)) : 0;
      const copies = avg(cards.map(s => (s.recent.copies ?? 0) - (s.prior.copies ?? 0)));
      result.push({x:[1,baseline,mean(players.get(row.player) ?? []),lift,decay,interaction,change,velocity,copies], y:row.winRate,n:row.matches});
    }
  }
  return result;
}

// Match-weighted logistic regression with standardized inputs fitted on past folds only.
function evaluate(train: Example[], test: Example[], columns: number) {
  const weights = Array<number>(columns).fill(0);
  const mean = weights.map((_,i)=> i ? train.reduce((sum,r)=>sum+r.x[i],0)/train.length : 0);
  const scale = mean.map((m,i)=>Math.max(.001,Math.sqrt(train.reduce((sum,r)=>sum+(r.x[i]-m)**2,0)/train.length)));
  const standardize = (r: Example)=>({...r,x:weights.map((_,i)=>(r.x[i]-mean[i])/scale[i])});
  const features = train.map(standardize);
  const predict = (x: number[])=>1/(1+Math.exp(-x.reduce((z,v,i)=>z+v*weights[i],0)));
  const total = train.reduce((sum,r)=>sum+r.n,0);
  for(let step=0; step<60; step++){
    const gradient = weights.map(()=>0);
    for(const r of features){
      const delta = r.n*(r.y-predict(r.x));
      for(let i=0;i<columns;i++) gradient[i]+=delta*r.x[i];
    }
    for(let i=0;i<columns;i++) weights[i]+=.5*(gradient[i]/total-.001*weights[i]);
  }
  let brier=0, loss=0, n=0;
  const bins = Array<number>(10).fill(0);
  for(const r of test){
    const p=Math.max(.000001,Math.min(.999999,predict(standardize(r).x)));
    brier+=r.n*(r.y*(1-p)**2+(1-r.y)*p*p);
    loss-=r.n*(r.y*Math.log(p)+(1-r.y)*Math.log(1-p));
    bins[Math.floor(p*10)] += r.n*(p-r.y);
    n+=r.n;
  }
  return {brier:brier/n,logLoss:loss/n,calibrationError:bins.reduce((s,v)=>s+Math.abs(v),0)/n};
}

async function load(file: string) {
  return JSON.parse(await readFile(new URL("../../../data/analysis/"+file+".json",import.meta.url),"utf8"));
}
const index: DeckCardIndexData = await load("deck-card-index");
const { sightings }: DeckSightingsData = await load("deck-sightings");
const lookup = new Map(sightings.map(s=>[s.deckId,s]));
const rows: Row[] = [];
for(const d of index.decks){
  const s=lookup.get(d.deckId);
  if(!s?.championName || s.format!=="standard" || !d.main.length || !(s.wins+s.losses+s.ties)) continue;
  const cards=new Map(decodeCardLines([...d.main,...d.material],index.cardNames).map(l=>[l.name,l.quantity]));
  rows.push({day:decayDay(s.eventDate),champion:s.championName,player:s.player,winRate:s.winRate,matches:s.wins+s.losses+s.ties,cards});
}
const end=rows.reduce((max,r)=>Math.max(max,r.day),0);
const train: Example[]=[];
for(let fold=6;fold>0;fold--){
  const test=examples(rows,end-90*fold);
  if(fold<=3 && test.length && train.length) console.log(JSON.stringify({
    through:new Date((end-90*(fold-1))*86400000).toISOString().slice(0,10),decks:test.length,
    baseline:evaluate(train,test,4),decay:evaluate(train,test,9),
  }));
  train.push(...test);
}
