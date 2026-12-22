import { useLayoutEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import Button from "../../components/ui/Button";
import { useBrowseState } from "../../lib/useBrowseState";

const minimum = 320;
const maximum = 528;
const clamp = (width: number) => Math.min(maximum, Math.max(minimum, Math.round(width)));

export default function WorkbenchSidebar({ children, collapsed, onToggle }: {
  children: (wide: boolean, toggleWidth: () => void) => ReactNode; collapsed: boolean; onToggle: () => void;
}) {
  const id = useId();
  const [saved, save] = useBrowseState("workbench-sidebar-width", minimum);
  const [preview, setPreview] = useState<number>();
  const drag = useRef<{ id: number; x: number; width: number } | null>(null);
  const width = preview ?? clamp(saved);
  // Drag previews only resize the container. Rebuild results on commit.
  const dock = useRef<HTMLDivElement>(null);
  // Only the floating controls follow the width preview. The card track stays fixed.
  useLayoutEffect(() => {
    const canvas = dock.current?.parentElement;
    canvas?.style.setProperty("--dock-overhang", collapsed ? "0px" : `${width - minimum}px`);
    return () => { canvas?.style.removeProperty("--dock-overhang"); };
  }, [collapsed, width]);
  const wide = saved > minimum;
  const contents = useMemo(() => children(wide, () => save(wide ? minimum : maximum)), [children, wide, save]);
  const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
  return <div ref={dock} className="workbench-dock" style={{ width: collapsed ? 48 : width }}
    data-resizing={preview !== undefined || undefined} data-expanded={!collapsed}>
    <Button size="sm" variant="ghost" className="workbench-toggle" title={label}
      aria-label={label} aria-expanded={!collapsed} aria-controls={id} onClick={onToggle}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="2" y="4" width="20" height="16" rx="3" />
        <path d="M15 4v16" />
        <path d={collapsed ? "m11 9-3 3 3 3" : "m7 9 3 3-3 3"} />
      </svg>
    </Button>
    {!collapsed && <div role="separator" tabIndex={0} aria-label="Resize sidebar" aria-orientation="vertical"
      aria-controls={id} aria-valuemin={minimum} aria-valuemax={maximum} aria-valuenow={width}
      aria-valuetext={`${width} pixels`} title="Drag or use arrow keys to resize. Double-click to reset."
      className="workbench-divider"
      onDoubleClick={() => save(minimum)}
      onKeyDown={event => {
        if (event.key === "Escape" && drag.current) {
          event.currentTarget.releasePointerCapture(drag.current.id);
          drag.current = null;
          setPreview(undefined);
          return;
        }
        const step = event.shiftKey ? 32 : 8;
        const next = { ArrowLeft: width + step, ArrowRight: width - step, Home: minimum, End: maximum }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        save(clamp(next));
      }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, width };
        setPreview(width);
      }}
      onPointerMove={event => {
        const start = drag.current;
        if (start?.id === event.pointerId) setPreview(clamp(start.width + start.x - event.clientX));
      }}
      onPointerUp={event => {
        const start = drag.current;
        if (start?.id === event.pointerId) save(clamp(start.width + start.x - event.clientX));
      }}
      onLostPointerCapture={event => {
        if (drag.current?.id !== event.pointerId) return;
        drag.current = null;
        setPreview(undefined);
      }}>
      {preview !== undefined && <span>{width} px</span>}
    </div>}
    <aside id={id} hidden={collapsed} aria-label="Deck tools" className="workbench-sidebar min-w-0">
      {contents}
    </aside>
  </div>;
}
