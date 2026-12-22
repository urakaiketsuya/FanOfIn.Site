import type { ReactNode } from "react";
import Button from "../../components/ui/Button";
import DisclosureChevron from "../../components/DisclosureChevron";
interface DeckSaveBarProps {
  onUndo: () => void; onRedo: () => void; canUndo: boolean; canRedo: boolean;
  busy: boolean;
  workbench?: { dirty: boolean; editing: boolean; review: ReactNode };
  changedEntries: number;
  orderChanged: boolean;
  currentChampion: string | null;
  detectedChampion: string | null;
  detailsOpen: boolean;
  saveAsNewVersion: boolean;
  changeNote: string;
  onDetailsOpenChange: (open: boolean) => void;
  onSaveModeChange: (saveAsNewVersion: boolean) => void;
  onChangeNote: (note: string) => void;
  onCancel: () => void;
  onSave: () => void;
}

export default function DeckSaveBar({ onUndo, onRedo, canUndo, canRedo, busy, changedEntries, orderChanged, currentChampion, detectedChampion, detailsOpen, saveAsNewVersion, changeNote, onDetailsOpenChange, onSaveModeChange, onChangeNote, onCancel, onSave, workbench }: DeckSaveBarProps) {
  const saveDisabled = workbench ? !workbench.dirty : false;
  const settings = <div id="mobile-deck-save-details" className="mt-4 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-3">
      {detectedChampion !== currentChampion && <p role="status" className={`text-sm ${detectedChampion && detectedChampion === currentChampion ? "text-ctp-subtext1" : "text-ctp-yellow"}`}>{detectedChampion ? `Champion detected: ${detectedChampion}${detectedChampion !== currentChampion ? ` (currently ${currentChampion ?? "none"})` : ""}` : `No Champion detected${currentChampion ? ` (currently ${currentChampion})` : ""}.`}</p>}
      <div className="mt-2 flex flex-wrap rounded-lg border border-ctp-surface1 bg-ctp-base p-1" role="group" aria-label="Save mode">
        <button type="button" aria-pressed={!saveAsNewVersion} onClick={() => onSaveModeChange(false)} className={`min-h-12 rounded-md px-3 text-xs font-medium ${!saveAsNewVersion ? "bg-ctp-blue text-ctp-base" : "text-ctp-subtext1"}`}>Update current deck</button>
        <button type="button" aria-pressed={saveAsNewVersion} onClick={() => onSaveModeChange(true)} className={`min-h-12 rounded-md px-3 text-xs font-medium ${saveAsNewVersion ? "bg-ctp-blue text-ctp-base" : "text-ctp-subtext1"}`}>Create new version</button>
      </div>
      <p className="mt-1 text-xs text-ctp-subtext0">{saveAsNewVersion ? "Keeps the current snapshot in version history." : "Replaces the current deck without adding a history snapshot."}</p>
      {saveAsNewVersion && <><button type="button" aria-expanded={detailsOpen} aria-controls="deck-change-note" onClick={() => onDetailsOpenChange(!detailsOpen)} className="flex min-h-12 flex-wrap items-center gap-2 text-sm text-ctp-blue">Change note (optional)<DisclosureChevron className={detailsOpen ? "rotate-180" : ""} /></button><div id="deck-change-note" hidden={!detailsOpen}><input aria-label="Change note" value={changeNote} maxLength={240} onChange={(event) => onChangeNote(event.target.value)} placeholder="What changed? (optional)" className="mt-2 w-full rounded-md border border-ctp-surface1 bg-ctp-base px-3 py-2 text-sm" /></div></>}
    </div>;
  const actions = <DeckEditActions {...{ onUndo, onRedo, canUndo, canRedo, busy, onCancel, onSave }} submit saveDisabled={saveDisabled} cancelDisabled={workbench && !workbench.editing} inline={!!workbench} saveLabel={saveAsNewVersion ? "Save version" : "Save"}>
      {changedEntries > 0 && `${changedEntries} changed ${changedEntries === 1 ? "entry" : "entries"}`}{orderChanged && (changedEntries > 0 ? " · Card order changed" : "Card order changed")}{!changedEntries && !orderChanged && "No changes"}
    </DeckEditActions>;
  return <form className="contents" onSubmit={(event) => { event.preventDefault(); if (!busy && !saveDisabled) onSave(); }}>
    {workbench ? <>{actions}{workbench.review}{workbench.editing && <details className="group">
      <summary className="flex min-h-control cursor-pointer list-none items-center justify-between px-2 text-xs font-medium">
        {saveAsNewVersion ? "Create new version" : "Update current deck"}<DisclosureChevron className="group-open:rotate-180" />
      </summary>
      {settings}
    </details>}</> : <>{settings}{actions}</>}
  </form>;
}

export function DeckEditActions({ children, onUndo, onRedo, canUndo, canRedo, busy, onCancel, onSave, saveLabel, saveDisabled, cancelDisabled, inline, submit }: Pick<DeckSaveBarProps, "onUndo" | "onRedo" | "canUndo" | "canRedo" | "busy" | "onCancel" | "onSave"> & {
  children: ReactNode; saveLabel: string; saveDisabled?: boolean; cancelDisabled?: boolean; inline?: boolean; submit?: boolean;
}) {
  return <div className={`mt-2 flex min-h-12 flex-wrap items-center gap-2 rounded-xl border border-ctp-blue/40 bg-ctp-mantle p-2 ${inline ? "sticky top-0 z-10" : "sticky bottom-2 z-20 shadow-xl"}`}>
    <div role={inline ? "status" : undefined} className={`min-w-0 basis-full text-xs text-ctp-subtext1 ${inline ? "" : "sm:flex-1 sm:basis-auto"}`}>{children}</div>
    <Button size="sm" aria-keyshortcuts={inline ? "Control+Z Meta+Z" : undefined} disabled={busy || !canUndo} onClick={onUndo}>Undo</Button>
    <Button size="sm" aria-keyshortcuts={inline ? "Control+Shift+Z Meta+Shift+Z" : undefined} disabled={busy || !canRedo} onClick={onRedo}>Redo</Button>
    <button type="button" disabled={busy || cancelDisabled} onClick={onCancel} className="min-h-12 shrink-0 rounded-md px-3 py-2 text-sm text-ctp-subtext1 disabled:opacity-50">Cancel</button>
    <button aria-keyshortcuts={inline ? "Control+S Meta+S" : undefined} disabled={busy || saveDisabled} type={submit ? "submit" : "button"} onClick={submit ? undefined : onSave} className="min-h-12 shrink-0 rounded-md bg-ctp-blue px-4 py-2 text-sm font-medium text-ctp-base disabled:opacity-50">{saveLabel}</button>
  </div>;
}
