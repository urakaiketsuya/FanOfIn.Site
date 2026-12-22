import type { Recap } from "./Rewind";

type CardOptions = {
  name: string;
  year: string;
  r: Recap;
  pair?: Recap["twin"];
  tier: string;
  illustration?: { img: HTMLImageElement; printed: boolean; cutout: boolean };
};

export function drawPlayerCard(
  ctx: CanvasRenderingContext2D, h: number,
  { name, year, r, pair, tier, illustration }: CardOptions,
) {
  const ink = "#111e2a";
  const paper = "#faf1da";
  const metal = pair ? "#cab4ff" : tier === "Gold" ? "#efc571" :
    tier === "Silver" ? "#d9e6ed" : "#95d4ed";
  const foil = ctx.createLinearGradient(0, 0, 1080, h);
  [metal, paper, metal, "#766857", metal, paper, metal].forEach(
    (color, i) => foil.addColorStop(i / 6, color),
  );
  const square = h === 1080;
  const story = h === 1920;
  const bar = h - (story ? 545 : square ? 325 : 420);
  const head = story ? 210 : square ? 130 : 160;
  function panel(x: number,y: number,w: number,height: number,fill: string | CanvasGradient, radius = 0) {
    ctx.beginPath();
    ctx.roundRect(x,y,w,height,radius);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function text(value: string, x: number, y: number, size: number, color: string,
    width = 935, serif = false) {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold " + size + "px " + (serif ? "Georgia, serif" : "sans-serif");
    ctx.fillText(value,x,y,width);
  }
  panel(0,0,1080,h,ink,52);
  panel(15,15,1050,h-30,foil,42);
  panel(25,25,1030,h-50,ink,34);
  panel(36,36,1008,h-72,paper,26);
  text(name,540,(head+36)/2, square ? 64 : 79, ink, 936, true);
  panel(36,head,1008,bar-head,ink);
  if (illustration) {
    const {img,printed,cutout} = illustration;
    // Use the illustration window only when falling back to a full printing.
    const w = img.width * (printed ? .78 : 1);
    const height = img.height * (printed ? .52 : 1);
    const x = printed ? img.width * .135 : 0;
    const y = printed ? img.height * .112 : 0;
    const area = bar-head;
    const scale = (cutout ? Math.min : Math.max)(1008/w, area/height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(36,head,1008,area);
    ctx.clip();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img,x,y,w,height,540-w*scale/2,head+(area-height*scale)*.18,w*scale,height*scale);
    ctx.restore();
  } else {
    text("✦",540,(bar+head)/2,280,metal);
  }
  const shade = ctx.createLinearGradient(0,bar-230,0,bar);
  shade.addColorStop(0,"#10192700");
  shade.addColorStop(1,"#101927fa");
  panel(36,bar-230,1008,230,shade);
  text(pair ? "× " + pair.name : r.champion?.[0] ?? "Grand Archive",540,bar-64,74,"#fff",910,true);
  panel(36,head,1008,6,foil);
  panel(36,bar,1008,6,foil);
  panel(36,bar+6,1008,76,ink);
  text(pair ? pair.similarity + "%   •   OMNIDEX TWINS" :
    ["PLAYER", "THE " + r.badges[0].toUpperCase(),r.element?.[0]].filter(Boolean).join("   ◆   "),
    540,bar+46,35,metal);
  const total = r.w + r.l + r.d;
  const stats = pair ? [[r.events + " / " + pair.events,"EVENTS"],[r.w + " / " + pair.w,"WINS"],[pair.shared,"SHARED CHAMPIONS"]] :
    [[r.events,"EVENTS"],[r.w,"WINS"],[total ? (100*r.w/total).toFixed(1)+"%" : "—","WIN RATE"]];
  const mid = bar + 82 + (h-bar-162)/2 - (square ? 0 : 32);
  stats.forEach(([value,label],i) => {
    const x = 204+i*336;
    if(i) panel(x-169,mid-54,2,105,"#bca882");
    text(String(value),x,mid-26,65,ink,308,true);
    text(String(label),x,mid+36,25,ink,302);
  });
  if (!square) {
    const summary = pair ? pair.champions.join("   ·   ") :
      [r.w+"W",r.l+"L",r.d+"D",r.best && "Best finish #"+r.best.place].filter(Boolean).join("   ·   ");
    text(summary,540,mid+99,34,ink);
  }
  panel(36,h-95,1008,65,ink);
  text("FAN OF INSIGHT    ◆    REWIND " + year + "    ◆    " + (pair ? "DUO" : tier.toUpperCase()+" FOIL"),540,h-62,26,metal);
}
