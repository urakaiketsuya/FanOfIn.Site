import type { Recap } from "./Rewind";

type CardOptions = {
  name: string;
  year: string;
  r: Recap;
  judge?: Recap["judging"];
  pair?: Recap["twin"];
  tier: string;
  illustration?: { img: HTMLImageElement; printed: boolean; cutout: boolean };
};

export function drawPlayerCard(
  ctx: CanvasRenderingContext2D, h: number,
  { name, year, r, pair, tier, illustration, judge }: CardOptions,
) {
  const ink = "#071321";
  const ivory = "#fff8e8";
  const metal = judge ? "#9de9cf" : pair ? "#ddc1ff" : tier === "Curio" ? "#ffdc91" :
    tier === "Silver" ? "#dce9f5" : "#9ddffe";
  const foil = ctx.createLinearGradient(0, 0, 1080, h);
  [metal, ivory, metal, "#947856", metal, ivory, metal].forEach(
    (color, i) => foil.addColorStop(i / 6, color),
  );
  const square = h === 1080;
  const story = h === 1920;
  const base = h - (story ? 640 : square ? 352 : 488);
  const top = 92;
  const artHeight = base + (story ? 110 : 80);
  const total = r.w + r.l + r.d;
  const title = pair ? name + " × " + pair.name : name;
  function text(value: string, x: number, y: number, size: number, color: string,
    width = 900, serif = false, tracking = 0) {
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold " + size + "px " + (serif ? "Georgia, serif" : "sans-serif");
    ctx.letterSpacing = tracking + "px";
    ctx.fillText(value, x, y, width);
  }
  function path(d: string, width = 0, paint: string | CanvasGradient = foil) {
    const shape = new Path2D(d);
    if (width) {
      ctx.lineWidth = width;
      ctx.strokeStyle = paint;
      ctx.stroke(shape);
    } else {
      ctx.fillStyle = paint;
      ctx.fill(shape);
    }
  }
  function star(x: number, y: number, radius: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(radius / 10, radius / 10);
    path("M0 -12 Q1 -1 10 0 Q1 1 0 12 Q-1 1 -10 0 Q-1 -1 0 -12", 0, metal);
    ctx.restore();
  }
  ctx.fillStyle = ink;
  ctx.fillRect(0, 0, 1080, h);
  if (illustration) {
    const { img, printed, cutout } = illustration;
    // Leave the printed cost and element icons outside the illustration window.
    const w = img.width * (printed ? .78 : 1);
    const height = img.height * (printed ? .49 : .96);
    const x = printed ? img.width * .135 : 0;
    const y = img.height * (printed ? .14 : .04);
    const scale = (cutout ? Math.min : Math.max)(1080/w, (artHeight-top)/height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, 1080, artHeight-top);
    ctx.clip();
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, x, y, w, height, (1080-w*scale)*.34,
      top, w*scale, height*scale);
    ctx.restore();
  } else {
    star(540, artHeight * .4, 155);
  }
  const veil = ctx.createLinearGradient(0,0,0,artHeight);
  veil.addColorStop(0,"#07132150");
  veil.addColorStop(.15,"#07132100");
  veil.addColorStop(.48,"#07132100");
  veil.addColorStop(.76,"#071321b5");
  veil.addColorStop(.97,ink);
  ctx.fillStyle = veil;
  ctx.fillRect(0,0,1080,artHeight);
  const glow = ctx.createRadialGradient(540,h,0,540,h,700);
  glow.addColorStop(0, pair ? "#482d615f" : "#29678c5f");
  glow.addColorStop(1,"#07132100");
  ctx.fillStyle = glow;
  ctx.fillRect(0,0,1080,h);

  // Mirrored bevels, corner engraving and a season inscription.
  path(`M73 20H1007L1060 73V${h-73}L1007 ${h-20}H73L20 ${h-73}V73Z`, 5);
  for (const dx of [1,-1]) for (const dy of [1,-1]) {
    ctx.save();
    ctx.translate(dx === 1 ? 0 : 1080, dy === 1 ? 0 : h);
    ctx.scale(dx,dy);
    path("M0 119V0H119Z",0,ink);
    path("M3 118L118 3M22 74L74 22M36 129V101L101 36H184", 3, metal);
    star(36,36,17);
    ctx.restore();
  }
  path("M29 92H1051M161 56H325L335 46M919 56H755L745 46", 3);
  star(348,47,12);
  star(732,47,12);
  path("M383 46L405 31V61ZM405 46L427 31V61Z",0,metal);
  text("REWIND " + year,563,50,32,metal,249,false,3);

  ctx.shadowColor = "#000b";
  ctx.shadowBlur = 12;
  text(title,540,base-(square ? 108 : 155),square ? 86 : 110,ivory,945,true);
  const subtitle = judge ? "GRAND ARCHIVE JUDGE" : pair ? pair.similarity + "% OMNIDEX TWINS" : "THE " + r.badges[0].toUpperCase();
  text(subtitle,540,base-(square ? 37 : 59),square ? 33 : 41,metal,850,false,5);
  ctx.shadowBlur = 0;
  path(`M84 ${base}H497 M583 ${base}H996`,2);
  star(540,base,24);
  star(500,base,8);
  star(580,base,8);
  const stats = judge ? [[judge.events,"JUDGED"],[judge.entries,"ENTRIES"],[judge.days,"DAYS"]] : pair ? [[r.events + " / " + pair.events,"EVENTS"],[r.w + " / " + pair.w,"WINS"],[pair.shared,"SHARED PICKS"]] :
    [[r.events,"EVENTS"],[r.w,"WINS"],[total ? (100*r.w/total).toFixed(1)+"%" : "—","WIN RATE"]];
  const middle = base + (story ? 153 : square ? 103 : 125);
  stats.forEach(([value,label],i) => {
    const x = 226+i*314;
    if(i) path(`M${x-157} ${middle-54}v108`,2);
    text(String(value),x,middle-15,square ? 75 : 91,ivory,290,true);
    text(String(label),x,middle+50,28,metal,277,false,3);
  });
  const champion = judge ? "Judge Rewind" : pair ? pair.champions.join("  ·  ") : r.champion?.[0] ?? "Grand Archive";
  const ribbon = middle+(story ? 154 : square ? 108 : 122);
  path(`M85 ${ribbon}l35 -35H960l35 35 -35 35H120Z`,0,foil);
  text(champion,540,ribbon+2,44,ink,795,true);
  if (!square) {
    const record = judge ? "Largest event · " + judge.largest.size + (judge.largest.size === 1 ? " entry" : " entries") : pair ? "Together  ·  " + (r.w+pair.w) + " wins" :
      [r.w+"W", r.l+"L", r.d+"D", r.best && "Best finish #"+r.best.place].filter(Boolean).join("   ·   ");
    text(record,540,ribbon+(story ? 111 : 84),38,ivory,880);
  }
  text("FAN OF INSIGHT    ◆    " + (judge ? "JUDGE" : pair ? "DUO" : tier.toUpperCase()+" FOIL"),
    540,h-(story ? 112 : 74),26,metal,800,false,4);
}
