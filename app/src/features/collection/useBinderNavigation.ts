import { useEffect, useRef, useState, type TouchEvent, type MouseEvent } from "react";
import { binderSpread, swipeStep } from "./collectionBinderLayout";

export function useBinderNavigation(index: number, count: number, preferSpread: boolean, go: (target: number) => void) {
  const container = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 720));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const paired = wide && preferSpread;
  const spread = binderSpread(index, count, paired);
  const start = useRef<{ x: number; y: number } | null>(null);
  const lastSwipe = useRef(-Infinity);
  const suppressClick = useRef(false);
  const gestures = {
    onPointerDown() { suppressClick.current = false; },
    onTouchStart(event: TouchEvent) {
      suppressClick.current = false;
      const touch = event.touches[0];
      start.current = event.touches.length === 1 && !(event.target as Element).closest("dialog")
        ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchCancel() { start.current = null; },
    onTouchEnd(event: TouchEvent) {
      const origin = start.current;
      start.current = null;
      if (!origin || event.touches.length) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - origin.x;
      const dy = touch.clientY - origin.y;
      const step = swipeStep(dx, dy);
      if (!step) {
        // Chromium can omit the compatibility click for a tap immediately following a swipe.
        // Only handle a stationary Quick Mark tap on the same button during that interval.
        if (event.timeStamp - lastSwipe.current < 400 && Math.hypot(dx, dy) < 8 && event.cancelable) {
          const button = (event.target as Element).closest<HTMLButtonElement>("button[data-quick-mark]");
          if (button && button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) {
            event.preventDefault();
            suppressClick.current = true;
            button.click();
          }
        }
        return;
      }
      lastSwipe.current = event.timeStamp;
      suppressClick.current = true;
      if (event.cancelable) event.preventDefault();
      const target = step > 0 ? spread.next : spread.previous;
      if (target >= 0) go(target);
    },
    onClickCapture(event: MouseEvent) {
      // Some touch browsers synthesize a click after touchend. Keep keyboard activation.
      if (suppressClick.current && event.detail > 0) {
        suppressClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      }
    },
  };
  return { container, wide, paired, spread, gestures };
}
