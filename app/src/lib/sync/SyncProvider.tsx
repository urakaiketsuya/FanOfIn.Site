import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { isOffline } from "../connectivity";
import type { SyncProgress } from "./cards";

const initialProgress: SyncProgress = { phase: "idle", fetched: 0, total: null };

const SyncContext = createContext<SyncProgress>(initialProgress);

export function SyncProvider({ children }: { children: ReactNode }) {
  const [progress, setProgress] = useState<SyncProgress>(initialProgress);
  const started = useRef(false);

  useEffect(() => {
    function start() {
      if (started.current) return;
      started.current = true;
      void import("./cards").then(({ syncCards }) => syncCards(setProgress)).catch((err: unknown) => {
        console.error("card sync failed", err);
        setProgress((p) => ({ ...p, phase: "error" }));
      });
    }
    // IndexedDB remains readable immediately. Defer only the network refresh.
    if (!isOffline()) start();
    else {
      window.addEventListener("online", start, { once: true });
      return () => window.removeEventListener("online", start);
    }
  }, []);

  return <SyncContext.Provider value={progress}>{children}</SyncContext.Provider>;
}

export function useSyncProgress(): SyncProgress {
  return useContext(SyncContext);
}

export function CatalogUpdateNotice() {
  const { usingSnapshot } = useSyncProgress();
  return usingSnapshot ? <p role="status" className="my-3 text-sm text-ctp-subtext1">Showing saved card data. Updates unavailable.</p> : null;
}
