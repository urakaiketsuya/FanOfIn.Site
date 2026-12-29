import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { isOffline } from "../../../lib/connectivity";
import { useToast } from "./ToastContext";
/** Browser connectivity is a hint, not confirmation that account changes have synced. */
export default function ConnectivityNotice() {
  const { pathname } = useLocation();
  const [offline, setOffline] = useState(isOffline);
  const { notify } = useToast();
  useEffect(() => {
    let wasOffline = isOffline();
    const lost = () => { wasOffline = true; setOffline(true); };
    const restored = () => {
      document.documentElement.removeAttribute("data-offline-shell");
      setOffline(false);
      if (wasOffline) notify({ tone: "info", message: "Device back online. You can retry any unsaved account changes.", key: "connectivity" });
      wasOffline = false;
    };
    window.addEventListener("offline", lost); window.addEventListener("online", restored);
    return () => { window.removeEventListener("offline", lost); window.removeEventListener("online", restored); };
  }, [notify]);
  return offline ? <p role="status" className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 px-4 py-2 text-sm text-ctp-yellow">
    <span>Offline. Some actions need an internet connection.</span>
    {pathname === "/" && <Link to="/cards/" className="inline-flex min-h-control items-center rounded px-2 text-ctp-blue underline focus-visible:outline-2">Browse cards</Link>}
  </p> : null;
}
