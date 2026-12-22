import DialogSheet from "../../components/ui/DialogSheet";

export default function WorkbenchShortcuts({ onDismiss }: { onDismiss: () => void }) {
  const modifier = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl";
  const shortcuts = [
    ["Open sidebar and find a card", "/"],
    ["Resize focused sidebar divider", "←", "→"],
    ["Minimum or maximum sidebar width", "Home", "End"],
    ["Browse search results", "↑", "↓"],
    ["Add the highlighted card", "Enter"],
    ["Return to the overview from search", "Esc"],
    ["Select a range of cards", "Shift", "Click"],
    ["Undo", modifier, "Z"],
    ["Redo", modifier, "Shift", "Z"],
    ["Save deck", modifier, "S"],
    ["Show keyboard shortcuts", "?"],
  ];
  return <DialogSheet title="Keyboard shortcuts" onDismiss={onDismiss}>
    <dl className="divide-y divide-ctp-surface0">
      {shortcuts.map(([label, ...keys]) => <div key={label} className="flex items-center justify-between gap-3 py-2 text-sm">
        <dt>{label}</dt>
        <dd className="flex gap-1">{keys.map(key => <kbd key={key} className="min-w-8 rounded-lg border border-ctp-surface1 bg-ctp-base px-2 py-1 text-center">{key}</kbd>)}</dd>
      </div>)}
    </dl>
  </DialogSheet>;
}
