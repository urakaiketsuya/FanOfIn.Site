import { useRef, type KeyboardEvent, type ReactNode } from "react";

export interface TabOption<T extends string> { key: T; label: string }

export default function Tabs<T extends string>({ tabs, active, onChange, label = "View", baseId, variant = "underline", wrap = false }: { tabs: TabOption<T>[]; active: T; onChange: (tab: T) => void; label?: string; baseId?: string; variant?: "underline" | "pill" | "neutral"; wrap?: boolean }) {
  const tablistRef = useRef<HTMLDivElement>(null);

  // Roving-tabindex tabs per the WAI-ARIA pattern: only the active tab is in the tab order, and
  // arrow/Home/End keys move focus *and* selection. `baseId` is optional – when a caller provides
  // it, each tab also gets an `id`/`aria-controls` that a sibling `role="tabpanel"` can target
  // (`${baseId}-panel-${key}`); existing callers keep working unchanged without it.
  function moveFocus(index: number) {
    const buttons = tablistRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[index]?.focus();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = tabs.length - 1;
    if (next === null) return;
    e.preventDefault();
    onChange(tabs[next].key);
    moveFocus(next);
  }

  const selectedUnderline = variant === "neutral" ? "border-ctp-text font-semibold text-ctp-text" : "border-ctp-blue font-medium text-ctp-blue";

  return (
    <div data-component="Tabs" ref={tablistRef} className={`flex max-w-full gap-1 ${wrap ? "flex-wrap" : "overflow-x-auto overscroll-x-contain scroll-smooth"} ${variant !== "pill" ? "border-b border-ctp-surface1" : ""}`} role="tablist" aria-label={label}>
      {tabs.map((tab, index) => {
        const selected = active === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={baseId ? `${baseId}-tab-${tab.key}` : undefined}
            aria-selected={selected}
            aria-controls={baseId ? `${baseId}-panel-${tab.key}` : undefined}
            tabIndex={selected ? 0 : -1}
            onClick={(event) => { onChange(tab.key); event.currentTarget.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "nearest", inline: "center" }); }}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={variant === "pill"
              ? `mb-1 min-h-control shrink-0 rounded-full px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ctp-blue ${selected ? "bg-ctp-blue/15 text-ctp-blue ring-1 ring-inset ring-ctp-blue" : "text-ctp-subtext1 hover:bg-ctp-surface0 hover:text-ctp-text"}`
              : `min-h-control shrink-0 focus-visible:outline-2 focus-visible:outline-ctp-blue border-b-2 px-3 py-2 text-sm transition-colors ${selected ? selectedUnderline : "border-transparent font-medium text-ctp-subtext1 hover:border-ctp-surface2 hover:text-ctp-text"}`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

/** Pairs with `Tabs baseId` so callers do not have to reproduce panel ids and ARIA wiring. */
export function TabPanel<T extends string>({ baseId, tab, active, children, className = "", keepMounted = false }: { baseId: string; tab: T; active: T; children: ReactNode; className?: string; keepMounted?: boolean }) {
  const selected = tab === active;
  if (!selected && !keepMounted) return null;
  return <div
    role="tabpanel"
    id={`${baseId}-panel-${tab}`}
    aria-labelledby={`${baseId}-tab-${tab}`}
    tabIndex={0}
    hidden={!selected}
    className={`motion-tab-panel ${className}`}
  >
    {children}
  </div>;
}
