import { useState } from "react";
import { Link } from "react-router-dom";
import Tabs, { TabPanel } from "../components/ui/Tabs";

const groups = [
  { key: "build", label: "Build", links: [
    ["Compare decks", "/compare"], ["Practice hands", "/goldfish"],
    ["Card packages", "/cards/packages"], ["Deck review", "/deck-review"],
    ["Community decks", "/community-decks"], ["Archetypes", "/archetypes"],
  ] },
  { key: "play", label: "Play", links: [
    ["Life tracker", "/life-tracker"], ["Match log", "/match-log"],
    ["Upcoming events", "/events/upcoming"], ["Find stores", "/stores"],
    ["Learn to play", "/learn-to-play"], ["Learning path", "/learn"], ["Ban list", "/cards/banlist"],
  ] },
  { key: "cards", label: "Cards", links: [
    ["Browse cards", "/cards"], ["Card discovery", "/card-discovery"],
    ["Staples", "/cards/staples"], ["Spoilers", "/cards/spoilers"],
    ["Artists", "/artists"], ["Art tags", "/cards/tags"],
  ] },
  { key: "stats", label: "Stats", links: [
    ["Metagame", "/metagame"], ["Battle chart", "/battle-chart"],
    ["Tournament results", "/events"], ["Player profiles", "/players"],
    ["Champions", "/champions"], ["Card stats", "/cards/stats"],
  ] },
];

export default function HomeTools() {
  const [active, setActive] = useState(groups[0].key);
  return <section className="mx-auto max-w-5xl px-4 pt-6 sm:px-8" aria-labelledby="home-tools-title">
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <h2 id="home-tools-title" className="text-xl font-bold">Explore tools</h2>
      <Tabs tabs={groups} active={active} onChange={setActive} baseId="home-tools" label="Tool categories" variant="pill" wrap />
    </div>
    {groups.map(({ key, links }) => <TabPanel key={key} tab={key} active={active} baseId="home-tools" className="mt-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {links.map(([label, to]) => <Link key={to} to={to} className="flex min-h-control items-center justify-between gap-1 rounded-xl border border-ctp-surface1 bg-ctp-mantle px-3 py-2 text-sm font-medium hover:border-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue">
          {label}<span aria-hidden="true" className="text-ctp-blue">→</span>
        </Link>)}
      </div>
    </TabPanel>)}
  </section>;
}
