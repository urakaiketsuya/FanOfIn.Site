import { useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { gatcgApi } from "../lib/api/client";
import { cardWithPrinting, type Card } from "@gatcg/shared";
import { previewCardImage } from "../lib/previewCards";
import CardImage from "./CardImage";

/**
 * The card-art box shared by every "visual" card grid on the site – full-bleed art, rounded
 * corners and a name fallback when no image is resolved, plus
 * optional corner/tag overlays for callers that need them. Originally DecklistView's Visual
 * display mode (`VisualCardTile`); also used by TopCardsSections' grid layout and
 * ChampionSynergy's New Releases section, so "the same component" shows up everywhere a card
 * grid does. Callers still supply their own Link wrapper and footer content
 * (name, count, price, combo info, etc.) since that varies per page.
 */
export default function CardArtTile({
  card,
  name,
  cornerBadge,
  tags,
  artworkOnly = false,
  editionUuid,
  imagePath,
  loading,
}: {
  loading?: "eager" | "lazy";
  editionUuid?: string;
  /** An exact catalog image path when the caller already knows the printing. */
  imagePath?: string;
  card: Card | undefined;
  name: string;
  cornerBadge?: ReactNode;
  tags?: string[];
  /** Wide deck covers crop the illustration above the printed rules. */
  artworkOnly?: boolean;
}) {
  const [failedPreview, setFailedPreview] = useState<string>();
  card = cardWithPrinting(card, editionUuid);
  const image = imagePath ?? card?.editions[0]?.image;
  const previewImage = previewCardImage(card);
  const [preview, setPreview] = useState<{ left: number; top: number; width: number }>();
  const src = image ? gatcgApi.imageUrl(image) : previewImage;

  function handleHover(event: PointerEvent<HTMLDivElement>) {
    // Some grids already provide a preview with face controls around the whole tile.
    if (!src || artworkOnly || event.pointerType !== "mouse" ||
        event.currentTarget.closest('[data-component="CardHoverPreview"]')) return;

    const margin = 8;
    const offset = 16;
    const width = Math.min(300, (window.innerHeight - 2 * margin) * 5 / 7, window.innerWidth - 2 * margin);
    const right = event.clientX + offset;
    setPreview({
      width,
      left: right + width + margin <= window.innerWidth ? right : Math.max(margin, event.clientX - offset - width),
      top: Math.max(margin, Math.min(event.clientY + offset, window.innerHeight - width * 7 / 5 - margin)),
    });
  }

  return (
    <div data-component="CardArtTile" onPointerEnter={handleHover} onPointerMove={handleHover} onPointerLeave={() => setPreview(undefined)} className={`relative overflow-hidden rounded bg-ctp-surface0 ${artworkOnly ? "aspect-[16/10]" : "aspect-[5/7]"}`}>
      {preview && src && createPortal(
        <img src={src} alt="" style={preview} onError={() => setPreview(undefined)}
          className="pointer-events-none fixed z-50 aspect-[5/7] rounded-lg border border-ctp-surface1 bg-ctp-surface0 object-contain shadow-xl" />,
        document.body,
      )}
      {image ? (
        <CardImage image={image} alt={name} loading={loading} className={artworkOnly ? "absolute left-[-6%] top-[-30%] w-[112%] max-w-none" : "h-full w-full object-cover"} />
      ) : previewImage && failedPreview !== previewImage ? (
        <img src={previewImage} alt={name} loading={loading ?? "lazy"} onError={() => setFailedPreview(previewImage)} className={artworkOnly ? "absolute left-[-6%] top-[-30%] w-[112%] max-w-none" : "h-full w-full object-contain"} />
      ) : (
        <span className={`flex h-full items-center justify-center text-center text-ctp-subtext0 ${artworkOnly ? "p-6 text-sm" : "p-1 text-[9px]"}`}>{name}</span>
      )}
      {cornerBadge !== undefined && (
        <span className="absolute right-1 top-1 rounded bg-ctp-base/90 px-1 text-[10px] text-ctp-text">{cornerBadge}</span>
      )}
      {tags && tags.length > 0 && (
        <div className="absolute inset-x-1 bottom-1 flex flex-wrap gap-0.5">
          {tags.map((tag) => (
            <span key={tag} className="rounded border border-ctp-surface1 bg-ctp-base/90 px-1 text-[9px] text-ctp-subtext1">
              {tag}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
