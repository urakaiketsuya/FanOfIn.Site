import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import AppErrorBoundary from "./components/AppErrorBoundary";
import SessionView from "./components/SessionView";
import { SyncProvider } from "./lib/sync/SyncProvider.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <BrowserRouter>
        <SyncProvider>
          <SessionView />
        </SyncProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const register = () => {
    void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).then(registration => {
      // Check long-lived standalone windows without forcing activation or reload.
      let checked = Date.now();
      document.addEventListener("visibilitychange", () => {
        if (document.hidden || !navigator.onLine || registration.waiting || Date.now() - checked < 3_600_000) return;
        checked = Date.now();
        void registration.update().catch(() => { /* Retry on a later visit. */ });
      });
    }).catch(error => {
      console.warn("Offline catalog unavailable", error);
    });
  };
  if (document.readyState === "complete") register();
  else window.addEventListener("load", register, { once: true });
}
