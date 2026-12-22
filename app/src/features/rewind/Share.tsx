import { useState } from "react";
import type { Card } from "@gatcg/shared";
import Button from "../../components/ui/Button";
import { gatcgApi } from "../../lib/api/client";
import type { Recap } from "./Rewind";

export default function Share({
  r,
  name,
  id,
  year,
  champ,
}: {
  r: Recap;
  name: string;
  id: string;
  year: string;
  champ?: Card;
}) {
  const [hide, setHide] = useState(true);
  const [portrait, setPortrait] = useState(true);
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
      const h = (canvas.height = portrait ? 1920 : 1080);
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
      const accent = "#a4c8e1";
      line("GRAND ARCHIVE    /    REWIND " + year, 115, 48, accent);
      line(name + (hide ? "" : " #" + id), 265, 108);
      line("The " + r.badges[0], 350, 60, accent);
      const art = champ?.editions[0]?.image;
      let drew = false;
      if (art) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = gatcgApi.imageUrl(art);
        try {
          await Promise.race([
            img.decode(),
            new Promise((_, reject) => setTimeout(reject, 3000)),
          ]);
          const height = h - 775;
          ctx.drawImage(img, 540 - height * 0.355, 390, height * 0.71, height);
          drew = true;
        } catch {
          /* Cross-origin artwork can be unavailable offline. */
        }
      }
      if (!drew) line("◀◀", h / 2 + 50, 220, accent);
      line(r.champion?.[0] ?? "Grand Archive", h - 310, 66);
      line(stats.join("  •  "), h - 215, 51, accent);
      if (r.best)
        line(
          "Best finish   #" + r.best.place + " of " + r.best.size,
          h - 145,
          44,
        );
      line("fanofin.site/rewind", h - 58, 36);
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject())),
      );
      const file = new File([blob], "Rewind-" + year + ".png", {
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
      <p>{stats.join(" · ")}</p>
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
          value={portrait ? "portrait" : "square"}
          onChange={(e) => setPortrait(e.target.value === "portrait")}
        >
          <option value="portrait">Portrait 9:16</option>
          <option value="square">Square 1:1</option>
        </select>
      </div>
      <div className="rw-row">
        <Button onClick={() => void save(false)}>Download PNG</Button>
        <Button onClick={() => void save(true)}>Share image</Button>
      </div>
      <small role="status">{message}</small>
    </div>
  );
}
