import RouteBreadcrumbs from "./components/RouteBreadcrumbs";
import DiscordIcon from "./components/DiscordIcon";
import { NAV_ENTRIES, entryIsActive, type NavEntry } from "./lib/navigation";
import AuroraBackground from "./components/AuroraBackground";
import ConnectivityNotice from "./components/ui/toast/ConnectivityNotice";
import ToastViewport from "./components/ui/toast/ToastViewport";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AppRoutes from "./routes";
import RandomFlavorFooter from "./components/RandomFlavorFooter";
import LoadingBar from "./components/LoadingBar";
import FeatureBanner from "./components/FeatureBanner";
import { initAnalytics, trackPageview } from "./lib/analytics";

function NavigationLink({ entry, onClick }: { entry: NavEntry; onClick?: () => void }) {
  const { pathname } = useLocation();
  const active = entryIsActive(entry, pathname);
  return (
    <Link
      to={entry.to}
      target={entry.external ? "_blank" : undefined}
      rel={entry.external ? "noopener noreferrer" : undefined}
      aria-label={entry.external ? `${entry.label} (opens in a new tab)` : undefined}
      aria-current={active ? (pathname === entry.to ? "page" : "location") : undefined}
      className={`flex min-h-control items-center rounded px-3 py-2 text-sm font-medium transition-colors xl:rounded-lg ${active ? "bg-forest-surface text-ctp-blue ring-1 ring-inset ring-ctp-blue/40" : "text-ctp-subtext1 hover:bg-ctp-base hover:text-ctp-text xl:hover:bg-ctp-mantle"}`}
      onClick={onClick}
    >
      {entry.icon === "discord" && <DiscordIcon />}{entry.label}
    </Link>
  );
}

export default function App() {
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  function closeMenu() {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }

  useEffect(() => {
    setMenuOpen(false);
  }, [location.key]);

  useEffect(() => {
    initAnalytics();
  }, []);

  useEffect(() => {
    trackPageview(location.pathname + location.search);
  }, [location.pathname, location.search]);

  return <div data-component="App" className="relative isolate min-h-screen bg-ctp-base text-ctp-text">
    <AuroraBackground />
    <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ctp-base focus:p-4 focus:text-ctp-blue">Skip to content</a>
    {!["/deck-builder", "/decks/draft", "/decks/new"].includes(location.pathname) && <FeatureBanner />}
    <header className="sticky top-0 z-40 flex max-h-dvh flex-col border-b border-ctp-surface0 bg-ctp-base/95 backdrop-blur">
      <div className="relative">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex min-h-control shrink-0 items-center font-semibold tracking-tight text-ctp-blue">Fan of Insight</Link>
          <nav className="hidden min-w-0 flex-wrap items-center gap-1 xl:flex" aria-label="Primary navigation">
            {NAV_ENTRIES.map(entry => <NavigationLink key={entry.to} entry={entry} />)}
          </nav>
          <div className="flex items-center gap-2">
            <button ref={menuButtonRef} type="button" onClick={() => setMenuOpen((value) => !value)} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="mobile-nav" className="flex min-h-control min-w-control items-center justify-center rounded-md border border-ctp-surface1 p-2 text-ctp-subtext1 hover:text-ctp-text xl:hidden">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">{menuOpen ? <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /> : <path d="M3 5h14M3 10h14M3 15h14" strokeLinecap="round" />}</svg>
            </button>
          </div>
        </div>
        <LoadingBar />
      </div>
      {menuOpen && <nav id="mobile-nav" onKeyDown={(event) => { if (event.key === "Escape") closeMenu(); }} className="min-h-0 overflow-y-auto overscroll-contain border-t border-ctp-surface0 bg-ctp-mantle px-4 py-3 xl:hidden" aria-label="Mobile navigation">
        <div className="space-y-1">
          {NAV_ENTRIES.map(entry => (
            <div key={entry.to} className="border-b border-ctp-surface0 pb-1 last:border-0">
              <NavigationLink entry={entry} onClick={closeMenu} />
            </div>
          ))}
        </div>
      </nav>}
      <ConnectivityNotice />
      <ToastViewport />
    </header>
    <main id="main-content" tabIndex={-1}><RouteBreadcrumbs /><AppRoutes /></main>
    <RandomFlavorFooter />
  </div>;
}
