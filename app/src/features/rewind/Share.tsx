import { useState } from "react";
import type { Card } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import { gatcgApi } from "../../lib/api/client";
import { cutoutsForChampion } from "../products/characterArt";
import type { Recap } from "./Rewind";

export default function Share({
  r,
  name,
  id,
  year,
  champ,
  twin = false,
}: {
  r: Recap;
  name: string;
  id: string;
  year: string;
  champ?: Card;
  twin?: boolean;
}) {
  const [hide, setHide] = useState(true);
  const [format, setFormat] = useState("card");
  const pair = twin ? r.twin : undefined;
  const tier = r.best?.place === 1 ? "Gold" : r.best && r.best.place <= 8 ? "Silver" : "Azure";
  const [message, setMessage] = useState("");
  const total = r.w + r.l + r.d;
  const stats = [
    r.events + (r.events === 1 ? " event" : " events"),
    ...(total
      ? [
          total + (total === 1 ? " match" : " matches"),
          ((100 * r.w) / total).toFixed(1) + "% won",
        ]
      : []),
  ];
  async function save(share: boolean) {
    setMessage("Preparing image…");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      const h = (canvas.height = format === "card" ? 1512 : format === "portrait" ? 1920 : 1080);
      const ctx = canvas.getContext("2d")!;
      const bg = ctx.createLinearGradient(0, 0, 1080, h);
      bg.addColorStop(0, "#1b3a57");
      bg.addColorStop(1, "#17191b");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 1080, h);
      ctx.strokeStyle = "#a4c8e128";
      ctx.lineWidth = 9;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        ctx.ellipse(
          950,
          80,
          730 - i * 16,
          330 - i * 9,
          i * 0.08,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }
      const line = (text: string, y: number, size: number, color = "#fff") => {
        ctx.textAlign = "center";
        ctx.font = "900 " + size + "px sans-serif";
        ctx.fillStyle = color;
        ctx.fillText(text, 540, y, size > 60 ? 960 : 930);
      };
      const accent = pair ? "#cfbfff" : tier === "Gold" ? "#ffda87" : tier === "Silver" ? "#dce7ef" : "#a4c8e1";
      const foil = ctx.createLinearGradient(0, 0, 1080, h);
      [accent, "#ffffff", "#75a1bf", accent, "#ffffff", accent].forEach(
        (color, index) => foil.addColorStop(index / 5, color),
      );
      ctx.strokeStyle = foil;
      for (const inset of [20, 43]) {
        ctx.lineWidth = inset === 20 ? 18 : 3;
        ctx.beginPath();
        ctx.roundRect(inset, inset, 1080 - inset * 2, h - inset * 2, 44);
        ctx.stroke();
      }
      line("FAN OF INSIGHT    /    REWIND " + year, 106, 35, accent);
      line(name + (hide ? "" : " #" + id), 211, 90);
      line(pair ? "× " + pair.name : "The " + r.badges[0], 287, 60, accent);
      const local = r.champion && cutoutsForChampion(r.champion[0])[0]?.image;
      const art = champ?.editions[0]?.image;
      const sources = [art && gatcgApi.imageUrl(art), local];
      let drew = false;
      for (const src of sources) {
        if (!src) continue;
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = src;
        try {
          await Promise.race([
            img.decode(),
            new Promise((_, reject) => setTimeout(reject, 3000)),
          ]);
          const scale = Math.min(1, 940 / img.width, (h - 725) / img.height);
          const height = scale * img.height;
          const width = scale * img.width;
          ctx.drawImage(img, 540 - width / 2, (h - 85 - height) / 2, width, height);
          drew = true;
          break;
        } catch {
          /* Offline fallback below. */
        }
      }
      if (!drew) {
        line("✦", h / 2 - 40, 180, accent);
        line(r.element?.[0] ?? "GRAND ARCHIVE", h / 2 + 50, 48);
      }
      line(pair ? pair.similarity + "% OMNIDEX TWINS" : r.champion?.[0] ?? "Grand Archive", h - 321, 64, accent);
      line(pair ? pair.champions.join("  •  ") : stats.join("  •  "), h - 237, 46);
      line(pair ? name + "  " + r.w + "W / " + r.events + " events     •     " +
        pair.name + "  " + pair.w + "W / " + pair.events + " events" :
        [r.w + " W", r.l + " L", r.d + " D", r.best && "Best finish #" + r.best.place].filter(Boolean).join("    ·    "),
        h - 168, 38);
      line((pair ? "DUO" : tier.toUpperCase() + " FOIL") + "    ✦    fanofin.site/rewind", h - 88, 32, accent);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject())),
      );
      const file = new File([blob], (pair ? "Twins-" : "Rewind-") + year + ".png", {
        type: "image/png",
      });
      if (share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        setMessage("");
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
        setMessage(share ? "Saved an image to share." : "");
      }
    } catch (error) {
      setMessage(
        error instanceof DOMException && error.name === "AbortError"
          ? ""
          : "Couldn’t share the image. Try Download.",
      );
    }
  }
  return (
    <div>
      {!pair && <>
      <p>{stats.join(" · ")}</p>
      <small>{tier} foil · {r.champion?.[0] ?? "Grand Archive"} player card</small>
      <div className="rw-row">
        <label>
          <input
            type="checkbox"
            checked={hide}
            onChange={() => setHide(!hide)}
          />{" "}
          Hide ID
        </label>
        <select
          aria-label="Image size"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
        >
          <option value="card">Player card 5:7</option>
          <option value="portrait">Portrait 9:16</option>
          <option value="square">Square 1:1</option>
        </select>
      </div></>}
      <div className="rw-row">
        <Button onClick={() => void save(false)}>{pair ? "Save twin card" : "Download PNG"}</Button>
        <Button onClick={() => void save(true)}>{pair ? "Share twins" : "Share image"}</Button>
      </div>
      <small role="status">{message}</small>
    </div>
  );
}
