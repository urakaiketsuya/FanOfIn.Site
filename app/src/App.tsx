import RouteBreadcrumbs from "./components/RouteBreadcrumbs";
import { ACCOUNT_NAV, MOBILE_NAV_ENTRIES, NAV_ENTRIES, entryIsActive, linkIsActive, type NavGroup } from "./lib/navigation";
import MenuDetails from "./components/ui/MenuDetails";
import AuroraBackground from "./components/AuroraBackground";
import ConnectivityNotice from "./components/ui/toast/ConnectivityNotice";
import ToastViewport from "./components/ui/toast/ToastViewport";
import DisclosureChevron from "./components/DisclosureChevron";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AppRoutes from "./routes";
import RandomFlavorFooter from "./components/RandomFlavorFooter";
import LoadingBar from "./components/LoadingBar";
import FeatureBanner from "./components/FeatureBanner";
import { initAnalytics, trackPageview } from "./lib/analytics";

function linkClass(active: boolean) {
  return `flex min-h-control items-center rounded px-3 py-2 text-sm font-medium ${active ? "bg-forest-surface text-ctp-blue ring-1 ring-inset ring-ctp-blue/40" : "text-ctp-subtext1 hover:bg-ctp-base hover:text-ctp-text"}`;
}

function NavigationLinks({ group, isActive, onNavigate }: {
  group: NavGroup;
  isActive: (to: string) => boolean;
  onNavigate?: () => void;
}) {
  return group.links.map(({ to, label, section }, index) => (
    <div key={to}>
      {section && <div className={`px-3 pb-1 pt-2 text-xs font-semibold text-ctp-subtext0 ${index > 0 ? "mt-1 border-t border-ctp-surface1" : ""}`}>{section}</div>}
      <Link to={to} aria-current={isActive(to) ? "page" : undefined} className={linkClass(isActive(to))} onClick={onNavigate}>{label}</Link>
    </div>
  ));
}

function DesktopNavMenu({ group, active, isActive }: {
  group: NavGroup;
  active: boolean;
  isActive: (to: string) => boolean;
}) {
  return <MenuDetails className="relative group/nav">
    <summary aria-current={active ? "location" : undefined} className={`flex min-h-control min-w-control cursor-pointer list-none items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ctp-blue [&::-webkit-details-marker]:hidden ${active ? "bg-forest-surface text-ctp-blue ring-1 ring-inset ring-ctp-blue/40" : "text-ctp-subtext1 hover:bg-ctp-mantle hover:text-ctp-text"}`}>
      {group.label}<DisclosureChevron className="ml-1 group-open/nav:rotate-180" />
    </summary>
    <div className="absolute right-0 top-full z-50 min-w-52 pt-2">
      <div className="max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain rounded-xl border border-ctp-surface1 bg-ctp-mantle p-1.5 shadow-xl shadow-black/20">
        <NavigationLinks group={group} isActive={isActive} />
      </div>
    </div>
  </MenuDetails>;
}

export default function App() {
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileGroup, setMobileGroup] = useState<string | null>(null);
  const location = useLocation();
  const isActive = (to: string) => linkIsActive(location.pathname, location.search, to);
  function closeMobileMenu() {
    setMenuOpen(false);
    setMobileGroup(null);
    menuButtonRef.current?.focus();
  }

  useEffect(() => {
    setMenuOpen(false);
    setMobileGroup(null);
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
            {NAV_ENTRIES.map(entry => {
              const active = entryIsActive(entry, location.pathname);
              return entry.kind === "group"
                ? <DesktopNavMenu key={entry.label} group={entry} active={active} isActive={isActive} />
                : <Link key={entry.to} to={entry.to} aria-current={active ? (isActive(entry.to) ? "page" : "location") : undefined} className={linkClass(active)}>{entry.label}</Link>;
            })}
          </nav>
          <nav className="hidden xl:block" aria-label="Account navigation">
            <DesktopNavMenu group={ACCOUNT_NAV} active={entryIsActive(ACCOUNT_NAV, location.pathname)} isActive={isActive} />
          </nav>
          <div className="flex items-center gap-2 xl:hidden">
            <button ref={menuButtonRef} type="button" onClick={() => setMenuOpen((value) => !value)} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} aria-controls="mobile-nav" className="flex min-h-control min-w-control items-center justify-center rounded-md border border-ctp-surface1 p-2 text-ctp-subtext1 hover:text-ctp-text xl:hidden">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">{menuOpen ? <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" /> : <path d="M3 5h14M3 10h14M3 15h14" strokeLinecap="round" />}</svg>
            </button>
          </div>
        </div>
        <LoadingBar />
      </div>
      {menuOpen && <nav id="mobile-nav" onKeyDown={(event) => { if (event.key === "Escape") closeMobileMenu(); }} className="min-h-0 overflow-y-auto overscroll-contain border-t border-ctp-surface0 bg-ctp-mantle px-4 py-3 xl:hidden" aria-label="Mobile navigation">
        <div className="space-y-1">{MOBILE_NAV_ENTRIES.map((entry) => {
          if (entry.kind === "link") {
            return (
              <section key={entry.to} className="border-b border-ctp-surface0 pb-1 last:border-0">
                <Link to={entry.to} aria-current={entryIsActive(entry, location.pathname) ? (isActive(entry.to) ? "page" : "location") : undefined} className={linkClass(entryIsActive(entry, location.pathname))} onClick={closeMobileMenu}>{entry.label}</Link>
              </section>
            );
          }
          const group = entry;
          const open = mobileGroup === group.label;
          const groupId = `mobile-links-${group.label.toLowerCase()}`;
          return <section key={group.label} className="border-b border-ctp-surface0 pb-1 last:border-0">
            <h2><button type="button" aria-expanded={open} aria-controls={groupId} aria-current={entryIsActive(group, location.pathname) ? "location" : undefined} onClick={() => setMobileGroup(open ? null : group.label)} className={`${linkClass(entryIsActive(group, location.pathname))} w-full justify-between text-left font-semibold`}><span>{group.label}</span><DisclosureChevron className={open ? "rotate-180" : ""} /></button></h2>
            <div id={groupId} hidden={!open} className="pb-2">
              {open && <NavigationLinks group={group} isActive={isActive} onNavigate={closeMobileMenu} />}
            </div>
          </section>;
        })}</div>
      </nav>}
      <ConnectivityNotice />
      <ToastViewport />
    </header>
    <main id="main-content" tabIndex={-1}><RouteBreadcrumbs /><AppRoutes /></main>
    <RandomFlavorFooter />
  </div>;
}
