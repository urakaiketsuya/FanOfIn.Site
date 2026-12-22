import { type RefObject, useEffect, useRef, useState } from "react";

type Feedback = { message: string; recovery?: "Undo" | "Redo" };

export function useWorkbenchFeedback(root: RefObject<HTMLElement | null>, revision: string, enabled: boolean) {
  const previous = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!enabled || !root.current) {
      previous.current = null;
      return;
    }
    const before = previous.current;
    const current = new Set<string>();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (const art of root.current.querySelectorAll<HTMLElement>("[data-drag-card]")) {
      const section = art.closest<HTMLElement>("[data-deck-section]")?.dataset.deckSection;
      const key = `${section}\0${art.dataset.dragCard}`;
      current.add(key);
      if (before && !before.has(key) && !reduced) {
        art.closest("article")?.animate([
          { outline: "2px solid var(--identity-accent)", outlineOffset: "1px" },
          { outline: "2px solid transparent", outlineOffset: "1px" },
        ], { duration: 1100, easing: "ease-in" });
      }
    }
    previous.current = current;
  }, [root, revision, enabled]);

  const [focused, setFocused] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  function report(message: string, recovery?: Feedback["recovery"]) {
    if (!message || !recovery) setFocused(false);
    setFeedback(message ? { message, recovery } : null);
  }
  useEffect(() => {
    if (!feedback?.recovery || focused) return;
    const timer = window.setTimeout(() => setFeedback(null), 8000);
    return () => window.clearTimeout(timer);
  }, [feedback, focused]);
  return { feedback, report, setFocused };
}
