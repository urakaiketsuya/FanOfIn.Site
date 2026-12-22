import { useEffect, useState, type FocusEvent, type MouseEvent, type ReactNode } from "react";
import { gatcgApi } from "../lib/api/client";

const PREVIEW_WIDTH = 220;
const PREVIEW_HEIGHT = PREVIEW_WIDTH * 1.4;
const CURSOR_OFFSET = 16;
const VIEWPORT_MARGIN = 8;

interface CardHoverPreviewProps {
  /** Edition image path (e.g. card.editions[0].image) – omit to render children with no hover behavior. */
  image: string | undefined;
  /** Alternate printed face from an edition's `other_orientations`. */
  backImage?: string;
  backAlt?: string;
  /** Use only when children fill a card-art box, with no name or statistics below it. */
  artOnly?: boolean;
  anchored?: boolean;
  alt: string;
  children: ReactNode;
}

/** Wraps text (a decklist card name, etc.) with a floating card image that follows the cursor on hover. */
export default function CardHoverPreview({ image, backImage, backAlt, artOnly = false, anchored = false, alt, children }: CardHoverPreviewProps) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [showBack, setShowBack] = useState(false);
  const [failedFaces, setFailedFaces] = useState<Set<"front" | "back">>(new Set());
  const hasBack = Boolean(backImage || backAlt);

  useEffect(() => {
    setShowBack(false);
    setFailedFaces(new Set());
  }, [image, backImage, backAlt]);

  const visible = pos !== null;
  useEffect(() => {
    if (!anchored || !visible) return;
    function dismiss() { setPos(null); }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") dismiss();
    }
    window.addEventListener("keydown", escape);
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
    };
  }, [anchored, visible]);

  if (!image) return <>{children}</>;

  function clamp(x: number, y: number) {
    const previewHeight = PREVIEW_HEIGHT + (hasBack ? 44 : 0);
    return {
      x: Math.max(VIEWPORT_MARGIN, Math.min(x, window.innerWidth - PREVIEW_WIDTH - VIEWPORT_MARGIN)),
      y: Math.max(VIEWPORT_MARGIN, Math.min(y, window.innerHeight - previewHeight - VIEWPORT_MARGIN)),
    };
  }

  function handleMove(e: MouseEvent) {
    setPos(clamp(e.clientX + CURSOR_OFFSET, e.clientY + CURSOR_OFFSET));
  }

  // Keyboard/touch users have no cursor to follow – anchor the preview to the focused element's
  // right edge instead, so tabbing through a card name still shows the card.
  function handleFocus(e: FocusEvent | MouseEvent) {
    const rect = e.currentTarget.getBoundingClientRect();
    const right = rect.right + CURSOR_OFFSET;
    const left = rect.left - CURSOR_OFFSET - PREVIEW_WIDTH;
    setPos(clamp(anchored && right + PREVIEW_WIDTH > window.innerWidth ? left : right, rect.top));
  }

  function showFace(event: MouseEvent<HTMLButtonElement>, back: boolean) {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setShowBack(back);
    setPos(clamp(rect.right + CURSOR_OFFSET, rect.top));
  }

  return (
    <span
      data-component="CardHoverPreview"
      className={anchored ? "relative block" : artOnly ? "relative block h-full" : "relative"}
      onDragStart={anchored ? () => setPos(null) : undefined}
      onMouseEnter={anchored ? handleFocus : handleMove}
      onMouseMove={anchored ? undefined : handleMove}
      onMouseLeave={() => setPos(null)}
      onFocus={handleFocus}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPos(null);
      }}
    >
      {children}
      {hasBack && <button
        type="button"
        onClick={(event) => showFace(event, !showBack)}
        aria-label={`Show ${showBack ? "front" : "reverse"} face of ${alt}`}
        title={`Show ${showBack ? "front" : "reverse"} face`}
        className={`${artOnly ? "absolute bottom-1 right-1 z-10" : "relative ml-1 align-middle"} inline-flex min-h-control min-w-control items-center justify-center rounded-md border border-ctp-surface1 bg-ctp-base/95 px-2 text-[10px] font-semibold text-ctp-blue shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ctp-blue/50`}
      >
        <span aria-hidden="true">{showBack ? "Front" : "Flip"}</span>
      </button>}
      {pos && <span className="pointer-events-none fixed z-50" style={{ left: pos.x, top: pos.y, width: PREVIEW_WIDTH }}>
        {failedFaces.has(showBack ? "back" : "front") || (showBack && !backImage) ? <span className="flex aspect-[5/7] w-full items-center justify-center rounded-lg border border-ctp-surface1 bg-ctp-mantle p-4 text-center text-sm text-ctp-subtext1 shadow-xl" role="img" aria-label={`${showBack ? backAlt ?? `${alt} reverse face` : alt} image unavailable`}>
          <span><span className="block font-semibold text-ctp-text">{showBack ? backAlt ?? `${alt} reverse face` : alt}</span><span className="mt-1 block">Image unavailable</span></span>
        </span> : <img
          src={gatcgApi.imageUrl(showBack && backImage ? backImage : image)}
          alt={showBack ? backAlt ?? `${alt} reverse face` : alt}
          onError={() => setFailedFaces((current) => new Set(current).add(showBack ? "back" : "front"))}
          className="pointer-events-none aspect-[5/7] w-full rounded-lg border border-ctp-surface1 bg-ctp-surface0 object-cover shadow-xl"
        />}
        {hasBack && <span onMouseMove={(event) => event.stopPropagation()} onFocus={(event) => event.stopPropagation()} className="pointer-events-auto mt-1 grid grid-cols-2 gap-1 rounded-lg border border-ctp-surface1 bg-ctp-base/95 p-1 shadow-lg" role="group" aria-label={`${alt} card face`}>
          <button type="button" aria-pressed={!showBack} onClick={() => setShowBack(false)} className={`min-h-9 rounded-md px-2 text-xs font-medium ${!showBack ? "bg-ctp-blue text-ctp-base" : "text-ctp-subtext1 hover:bg-ctp-surface0"}`}>Front</button>
          <button type="button" aria-pressed={showBack} onClick={() => setShowBack(true)} className={`min-h-9 rounded-md px-2 text-xs font-medium ${showBack ? "bg-ctp-blue text-ctp-base" : "text-ctp-subtext1 hover:bg-ctp-surface0"}`}>Back</button>
        </span>}
      </span>}
    </span>
  );
}
