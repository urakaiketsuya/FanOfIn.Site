import { MentionedCards } from "./TutorialCards";
import { mentionedCards } from "./cardMentions";
import RuleText from "./RuleText";
import ChampionMessage from "../../components/ChampionMessage";
import Practice from "./Practice";
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import PageLayout from "../../components/layout/PageLayout";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import Panel from "../../components/ui/Panel";
import Tabs, { TabPanel } from "../../components/ui/Tabs";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { examples, type Part } from "./cards";

type Role = keyof typeof examples;
type View = Role | "practice";
const tabs: { key: View; label: string }[] = [
  { key: "champion", label: "Champion" }, { key: "action", label: "Action" },
  { key: "ally", label: "Ally" }, { key: "practice", label: "Practice" },
];

function PrintedCard({ kind, part }: { kind: Role; part?: Part }) {
  const { name, slug } = examples[kind];
  return <figure className="min-w-0 text-center">
    <div className="pointer-events-none relative mx-auto max-w-48 overflow-hidden rounded-xl shadow-lg sm:max-w-72">
      <CardArtTile card={undefined} imagePath={`/images/spoilers/${slug}.webp`} name={name} loading="eager" />
      {part && <div aria-hidden="true" className="absolute rounded-md border-2 border-white"
        style={{ left: part[2] + "%", top: part[3] + "%", width: part[4] + "%", height: part[5] + "%", boxShadow: "0 0 0 500px rgb(0 0 0 / 45%), 0 0 0 2px #38bdf8" }} />}
    </div>
    <figcaption><Link to={`/cards/${slug}`} className="inline-flex min-h-control items-center rounded text-sm font-semibold text-ctp-blue hover:underline focus-visible:outline-2">{name}</Link></figcaption>
  </figure>;
}

function Anatomy({ kind, advance }: { kind: Role; advance: () => void }) {
  const { parts } = examples[kind];
  const [selected, select] = useState(0);
  const part = parts[selected];
  const references = mentionedCards(part[1], [examples[kind]]);
  const diagram = useRef<HTMLDivElement>(null);
  return <div ref={diagram} className="grid scroll-mt-20 items-center gap-2 sm:grid-cols-[42%_1fr] sm:gap-8">
    <PrintedCard kind={kind} part={part} />
    <div className="space-y-3">
      <div aria-live="polite" aria-atomic="true">
        <h2 className="text-xl font-bold">{part[0]} <span className="text-sm font-normal text-ctp-subtext0">· {selected + 1} of {parts.length}</span></h2>
        <ChampionMessage className="mt-1" speaker="Casella" imageUrl={`/images/spoilers/${examples.champion.slug}.webp`}>
          <RuleText cards={references}>{part[1]}</RuleText>
          <MentionedCards cards={references.slice(1)} />
        </ChampionMessage>
      </div>
      <div role="group" aria-label="Highlight a card part" className="grid grid-cols-3 gap-2">
        {parts.map(([label], index) => <Button key={label} size="sm" aria-pressed={selected === index}
          className="aria-pressed:border-ctp-blue aria-pressed:bg-ctp-blue/15 aria-pressed:underline" onClick={() => {
            select(index);
            const bounds = diagram.current?.getBoundingClientRect();
            if (bounds && bounds.top < 80 && window.innerHeight >= bounds.height + 80) {
              diagram.current?.scrollIntoView({ block: "start" });
            }
          }}>{label}</Button>)}
      </div>
      <Button variant="primary" className="w-full" onClick={advance}>
        {kind === "champion" ? "Read an action" : kind === "action" ? "Read an ally" : "Try a match"}
      </Button>
    </div>
  </div>;
}

export default function LearnToPlay() {
  useDocumentTitle("Learn to play Grand Archive with Casella");
  const [params, setParams] = useSearchParams();
  const active = tabs.find(tab => tab.key === params.get("view"))?.key ?? "champion";
  const challenge = params.get("mode") === "challenge";
  const top = useRef<HTMLDivElement>(null);
  function change(view: View) {
    setParams({ view, ...(challenge ? { mode: "challenge" } : {}) }, { replace: true, preventScrollReset: true });
  }
  return <PageLayout width="standard">
    <PageHeader eyebrow="Casella · Re:Collection" title="Learn to play Grand Archive"
      description={active === "practice" ? "Beat Beatrice in a guided match or take the challenge with hints on request." : "Explore the markings on three cards, then play a match against Beatrice."} />
    <div ref={top} className="scroll-mt-20">
      <Tabs baseId="casella" label="Explore cards or practice" wrap tabs={tabs} active={active} onChange={change} />
      {tabs.map(({ key }, i) => <TabPanel key={key} baseId="casella" tab={key} active={active} keepMounted className="mt-4">
        {key === "practice" ? <>
          <div role="group" aria-label="Practice mode" className="mb-3 flex gap-2">
            {(["Guided", "Challenge"] as const).map(mode => <Button key={mode}
              aria-pressed={challenge === (mode === "Challenge")}
              className="flex-1 aria-pressed:border-ctp-teal aria-pressed:bg-ctp-teal/15 aria-pressed:text-ctp-teal sm:max-w-40"
              onClick={() => setParams({ view: "practice", ...(mode === "Challenge" ? { mode: "challenge" } : {}) }, { replace: true, preventScrollReset: true })}>
              {mode}
            </Button>)}
          </div>
          <Practice challenge={challenge} />
        </> : <Panel><Anatomy kind={key} advance={() => {
          change(tabs[i + 1].key);
          top.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i + 1]?.focus();
          top.current?.scrollIntoView({ block: "start" });
        }} /></Panel>}
      </TabPanel>)}
    </div>
  </PageLayout>;
}
