import { useLayoutEffect, useRef } from "react";
import { matchPath, useLocation, useNavigationType } from "react-router-dom";

// Cached data and lazy routes can leave the document too short on the first paint.
function restorePosition(top: number) {
  const observer = new ResizeObserver(restore);
  let settled: number | undefined;
  const timer = window.setTimeout(stop, 5000);
  const input = ["wheel", "touchstart", "keydown", "pointerdown"];
  function stop() {
    observer.disconnect();
    window.clearTimeout(settled);
    window.clearTimeout(timer);
    input.forEach(event => window.removeEventListener(event, stop));
  }
  function restore() {
    window.scrollTo({ top, behavior: "instant" });
    // Allow late content above the target to settle before releasing scroll anchoring.
    window.clearTimeout(settled);
    if (Math.abs(window.scrollY - top) < 1) settled = window.setTimeout(stop, 250);
  }
  input.forEach(event => window.addEventListener(event, stop, { passive: true }));
  observer.observe(document.body);
  restore();
  return stop;
}

export function useCardScroll() {
  const { key, pathname, hash } = useLocation();
  const navigation = useNavigationType();
  const positions = useRef(new Map<string, number>());
  const previous = useRef(pathname);

  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = pathname;
    const saved = positions.current;
    const cardRoute = matchPath("/cards/:slug", pathname);
    let stop: (() => void) | undefined;
    if (!hash && pathname !== from) {
      if (navigation === "POP") {
        const top = saved.get(key);
        if (top !== undefined && (cardRoute || matchPath("/cards/:slug", from))) {
          stop = restorePosition(top);
        }
      } else if (cardRoute) {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    }

    // Capture while the old page still has its full height, before route teardown.
    function remember() {
      saved.set(key, window.scrollY);
      if (saved.size > 100) saved.delete(saved.keys().next().value!);
    }
    remember();
    window.addEventListener("scroll", remember, { passive: true });
    return () => {
      stop?.();
      window.removeEventListener("scroll", remember);
    };
  }, [key, pathname, hash, navigation]);
}
