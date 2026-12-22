import { useState } from "react";
import { DECK_SORTS, EDITOR_GROUPS, type EditorLayout } from "../../lib/decklistArrangement";
import DisclosureChevron from "../DisclosureChevron";
import Button from "../ui/Button";
import DialogSheet from "../ui/DialogSheet";
import { Select } from "../ui/FormControl";

export default function WorkbenchLayout({ layout, onLayout, density, onDensity }: {
  layout: EditorLayout; onLayout: (layout: EditorLayout) => void;
  density: string; onDensity: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const view = layout.view ?? "grid";
  return <>
    <Button size="sm" className="flex items-center gap-1 rounded-full" aria-haspopup="dialog" onClick={() => setOpen(true)}>View <DisclosureChevron /></Button>
    {open && <DialogSheet title="Deck layout" onDismiss={() => setOpen(false)}
      footer={<Button variant="primary" onClick={() => setOpen(false)}>Done</Button>}>
      <div className="grid gap-4 text-sm [&_select]:mt-1 [&_select]:w-full">
        <fieldset>
          <legend className="mb-2">View</legend>
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-ctp-mantle p-1">
            {(["grid", "stacks", "list"] as const).map(mode =>
              <Button key={mode} variant={view === mode ? "primary" : "ghost"} aria-pressed={view === mode}
                onClick={() => onLayout({ ...layout, view: mode })}>
                {mode === "grid" ? "Grid" : mode === "stacks" ? "Stacks" : "List"}
              </Button>)}
          </div>
        </fieldset>
        <label>Group by<Select value={layout.group} onChange={event => onLayout({ ...layout, group: event.target.value as EditorLayout["group"] })}>
          {Object.entries(EDITOR_GROUPS).map(([key, label]) => <option key={key} value={key}>{key === "none" && view === "stacks" ? "Automatic (cost)" : label}</option>)}
        </Select></label>
        <label>Sort by<Select value={layout.sort} onChange={event => onLayout({ ...layout, sort: event.target.value as EditorLayout["sort"] })}>
          {(["original", "name", "cost"] as const).map(key => <option key={key} value={key}>{DECK_SORTS[key]}</option>)}
        </Select></label>
        {view !== "list" && <label>Card size<Select value={density} onChange={event => onDensity(event.target.value)}>
          <option value="compact">Compact</option>
          <option value="standard">Standard</option>
          <option value="large">Large</option>
        </Select></label>}
      </div>
    </DialogSheet>}
  </>;
}
