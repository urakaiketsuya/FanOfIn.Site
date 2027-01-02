import { createPortal } from "react-dom";
import ToastViewport from "./toast/ToastViewport";
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import Button from "./Button";

const activeSheets = new Set<HTMLDialogElement>();
let unlockedOverflow = "";

/** Native modal isolation, focus restoration and explicit draft dismissal for all sheets. */
export default function DialogSheet({ title, children, onDismiss, dismissLabel = "Close", dismissible = true, dirty = false, footer, fullScreen = false, bottomOnMobile = false, compact = false, returnFocusTo }: {
  title: string; children: ReactNode; onDismiss: () => void; dismissLabel?: string;
  dismissible?: boolean; dirty?: boolean; footer?: ReactNode; fullScreen?: boolean; bottomOnMobile?: boolean; compact?: boolean;
  returnFocusTo?: RefObject<HTMLElement | null>;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef(returnFocusTo?.current ?? document.activeElement);
  const keepEditing = useRef<HTMLButtonElement>(null);
  const [closing, setClosing] = useState(false);
  const dismissed = useRef(false);
  const dismissCallback = useRef(onDismiss);
  useEffect(() => { dismissCallback.current = onDismiss; }, [onDismiss]);
  function finishDismiss() {
    if (dismissed.current) return;
    dismissed.current = true;
    dismissCallback.current();
  }
  useEffect(() => {
    if (!closing) return;
    // Fallback for interrupted animations or a stylesheet that has not loaded.
    const timer = window.setTimeout(finishDismiss, 220);
    return () => window.clearTimeout(timer);
  }, [closing]);
  function close() {
    if (closing || dismissed.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) finishDismiss();
    else setClosing(true);
  }
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    const previousFocus = returnFocus.current;
    if (!dialog) return;
    if (activeSheets.size === 0) unlockedOverflow = document.body.style.overflow;
    activeSheets.add(dialog);
    document.body.style.overflow = "hidden";
    if (!dialog.open) dialog.showModal();
    return () => {
      // Release native modal isolation even when a mutation removes the sheet's owner.
      dialog.close();
      activeSheets.delete(dialog);
      if (activeSheets.size === 0) document.body.style.overflow = unlockedOverflow;
      queueMicrotask(() => { if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true }); });
    };
  }, []);
  useEffect(() => {
    if (confirmDiscard) keepEditing.current?.focus();
    else if (!ref.current?.contains(document.activeElement)) ref.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [confirmDiscard]);
  function dismiss() {
    if (!dismissible || closing) return;
    if (confirmDiscard) { setConfirmDiscard(false); return; }
    if (dirty) setConfirmDiscard(true);
    else close();
  }
  return createPortal(<dialog ref={ref} data-closing={closing} onAnimationEnd={event => { if (event.target === event.currentTarget && event.animationName === "sheet-exit") finishDismiss(); }} aria-labelledby={titleId} onKeyDown={event => {
      if (event.key !== "Tab" || (event.target as Element).closest("dialog") !== ref.current) return;
      const items = [...(ref.current?.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [tabindex]') ?? [])]
        .filter(item => item.tabIndex >= 0 && !item.matches(":disabled") && item.getClientRects().length > 0);
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }} onCancel={event => { event.preventDefault(); event.stopPropagation(); dismiss(); }}
    onClick={event => { if (event.target === event.currentTarget) dismiss(); }}
    className={compact ? "motion-sheet fixed inset-0 m-auto max-h-[85dvh] w-[calc(100%-2rem)] max-w-md overflow-clip rounded-2xl border border-ctp-surface1 bg-ctp-base p-0 text-ctp-text shadow-xl backdrop:bg-black/60" : `motion-sheet fixed bottom-0 left-auto right-0 m-0 w-full max-w-none overflow-clip border-0 bg-ctp-base p-0 text-ctp-text backdrop:bg-black/60 ${bottomOnMobile ? "top-auto max-h-[88dvh] rounded-t-2xl sm:top-0 sm:h-dvh sm:max-h-dvh sm:rounded-none" : "top-0 h-dvh max-h-dvh"} ${fullScreen ? "" : "sm:max-w-xl sm:border-l sm:border-ctp-surface1"}`}>
    <div inert={closing} className={`flex flex-col ${compact ? "max-h-[85dvh]" : bottomOnMobile ? "max-h-[88dvh] sm:h-full sm:max-h-none" : "h-full"}`}>
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-ctp-surface1 bg-ctp-mantle p-3">
        <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
        <Button disabled={!dismissible} onClick={dismiss}>{dismissLabel}</Button>
      </header>
      <ToastViewport dialog />
      {confirmDiscard ? <div className="space-y-4 p-4" role="alert">
        <p>Discard your unsaved changes?</p>
        <div className="flex flex-wrap gap-2">
          <button ref={keepEditing} type="button" onClick={() => setConfirmDiscard(false)} className="min-h-control rounded-lg bg-ctp-blue px-4 text-ctp-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue">Keep editing</button>
          <Button variant="danger" onClick={close}>Discard changes</Button>
        </div>
      </div> : null}
      <div hidden={confirmDiscard} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{children}</div>
      {footer && !confirmDiscard && <footer className="shrink-0 border-t border-ctp-surface1 bg-ctp-base p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</footer>}
    </div>
  </dialog>, document.body);
}
