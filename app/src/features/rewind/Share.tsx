import { useState } from "react";
import type { Card } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import { drawPlayerCard } from "./drawPlayerCard";
import { gatcgApi } from "../../lib/api/client";
import { cutoutsForChampion } from "../products/characterArt";
import type { Recap } from "./Rewind";

export default function Share({
  r,
  name,
  id,
  year,
  champ,
  portrait,
  judgeOnly = false,
  twin = false,
}: {
  r: Recap;
  name: string;
  id: string;
  year: string;
  champ?: Card;
  portrait?: string;
  judgeOnly?: boolean;
  twin?: boolean;
}) {
  const [hide, setHide] = useState(true);
  const [format, setFormat] = useState("card");
  const judge = judgeOnly ? r.judging : undefined;
  const pair = twin ? r.twin : undefined;
  const tier = r.best?.place === 1 ? "Curio" : r.best && r.best.place <= 8 ? "Silver" : "Azure";
  const [message, setMessage] = useState("");
  const total = r.w + r.l + r.d;
  const stats = judge ? [
    judge.events + (judge.events === 1 ? " event" : " events"),
    judge.entries + (judge.entries === 1 ? " entry" : " entries"),
    judge.days + (judge.days === 1 ? " day" : " days"),
  ] : [
    r.events + (r.events === 1 ? " event" : " events"),
    ...(total
      ? [
          total + (total === 1 ? " match" : " matches"),
          ((100 * r.w) / total).toFixed(1) + "% won",
        ]
      : []),
  ];
  async function copyLink() {
    const url = `https://fanofin.site/rewind/${year}/${id}/${judge ? "judge/" : ""}`;
    try {
      await navigator.clipboard.writeText(url);
      setMessage(judge ? "Judge link copied." : "Player link copied.");
    } catch {
      setMessage(url);
    }
  }
  async function save(share: boolean) {
    setMessage("Preparing image…");
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      const h = (canvas.height = format === "card" ? 1512 : format === "portrait" ? 1920 : 1080);
      const ctx = canvas.getContext("2d")!;
      const local = r.champion && cutoutsForChampion(r.champion[0])[0]?.image;
      const art = champ?.editions[0]?.image;
      const sources = judge ? ["/media/products/PRD/banner.jpg"] : [portrait && "/rewind-data/" + portrait, art && gatcgApi.imageUrl(art), local, "/media/products/PRD/banner.jpg"];
      let illustration;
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
          const printed = !!art && src === gatcgApi.imageUrl(art);
          illustration = { img, printed, cutout: src === local };
          break;
        } catch {
          /* Offline fallback below. */
        }
      }
      drawPlayerCard(ctx, h, {
        name: name + (hide ? "" : " #" + id), year, r, pair, tier, illustration, judge,
      });
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject())),
      );
      const file = new File([blob], (judge ? "Judge-" : pair ? "Twins-" : "Rewind-") + year + ".png", {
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
      <small>{judge ? "Judge card" : tier + " foil · " + (r.champion?.[0] ?? "Grand Archive") + " player card"}</small>
      <div className="rw-row">
        <label>
          <input
            type="checkbox"
            checked={hide}
            onChange={() => setHide(!hide)}
          />{" "}
          Hide ID on image
        </label>
        <select
          aria-label="Image size"
          value={format}
          onChange={(e) => setFormat(e.target.value)}
        >
          <option value="card">{judge ? "Judge" : "Player"} card 5:7</option>
          <option value="portrait">Portrait 9:16</option>
          <option value="square">Square 1:1</option>
        </select>
      </div></>}
      <div className="rw-row">
        <Button onClick={() => void save(false)}>{pair ? "Save twin card" : "Download PNG"}</Button>
        <Button onClick={() => void save(true)}>{pair ? "Share twins" : "Share image"}</Button>
        {!pair && <Button onClick={() => void copyLink()}>{judge ? "Copy judge link" : "Copy player link"}</Button>}
      </div>
      <small role="status">{message}</small>
    </div>
  );
}
