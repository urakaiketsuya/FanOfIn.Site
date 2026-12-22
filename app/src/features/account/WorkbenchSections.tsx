import { useEffect, useRef, useState } from "react";
import { EDIT_SECTIONS } from "../../components/deck-editor/EditableDecklistGrid";
import Button from "../../components/ui/Button";
import type { EditableDeck } from "../../lib/deckEditing";
import { useChangeMotion } from "../../lib/useChangeMotion";

export default function WorkbenchSections({ deck, onJump }: {
  deck: EditableDeck;
  onJump: (section: string) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState<string>();
  const visible = EDIT_SECTIONS.filter(({ key }) => deck[key]?.length).map(({ key }) => key).join(",");
  useEffect(() => {
    const bar = nav.current?.closest<HTMLElement>(".workbench-selection");
    const root = bar?.closest<HTMLElement>("[data-deck-workbench]");
    if (!bar || !root) return;
    const sections = Array.from(root.querySelectorAll<HTMLElement>("details[data-deck-section]"));
    function update() {
      if (!bar?.getClientRects().length) return;
      const edge = bar.getBoundingClientRect().bottom + 20;
      let active = sections[0];
      for (const section of sections) {
        const { top } = section.getBoundingClientRect();
        // Short sections at the end may never reach the pinned navigation.
        if (top <= edge || (section.contains(document.activeElement) && top < window.innerHeight - 80)) active = section;
      }
      setCurrent(active?.dataset.deckSection);
    }
    const observer = new ResizeObserver(update);
    sections.forEach(section => observer.observe(section));
    window.addEventListener("scroll", update, { passive: true });
    root.addEventListener("focusin", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
      root.removeEventListener("focusin", update);
    };
  }, [visible]);

  return <nav ref={nav} aria-label="Deck sections" className="workbench-sections">
    {[...EDIT_SECTIONS, { key: "maybeboard" as const, title: "Maybe" }].map(({ key, title }) => {
      const lines = deck[key];
      if (key !== "maybeboard" && !lines?.length) return null;
      return <Button key={key} variant="ghost" size="sm" aria-current={current === key ? "location" : undefined}
        onClick={() => onJump(key)}>
        {title} <SectionCount count={lines?.reduce((total, line) => total + line.quantity, 0) ?? 0} />
      </Button>;
    })}
  </nav>;
}

function SectionCount({ count }: { count: number }) {
  const ref = useChangeMotion<HTMLSpanElement>(count, "highlight");
  return <span ref={ref}>{count}</span>;
}
