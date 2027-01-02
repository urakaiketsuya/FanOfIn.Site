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
  const diagram = useRef<HTMLDivElement>(null);
  return <div ref={diagram} className="grid scroll-mt-20 items-center gap-2 sm:grid-cols-[42%_1fr] sm:gap-8">
    <PrintedCard kind={kind} part={part} />
    <div className="space-y-3">
      <div aria-live="polite" aria-atomic="true">
        <h2 className="text-xl font-bold">{part[0]} <span className="text-sm font-normal text-ctp-subtext0">· {selected + 1} of {parts.length}</span></h2>
        <p className="mt-1 min-h-24 text-sm leading-6 text-ctp-subtext1">{part[1]}</p>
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
        {kind === "champion" ? "Read an action" : kind === "action" ? "Read an ally" : "Try a turn"}
      </Button>
    </div>
  </div>;
}

const steps = [
  { title: "Pay for Opening Refrain", text: "It’s your main phase. Casella is your champion and Gusty Fan is awake from last turn. You have Opening Refrain and two other cards in hand. How do you pay the yellow 2?", choices: ["Banish two cards", "Reserve both other cards"], correct: 1, hint: "Banishment pays memory costs. Reserve moves cards from hand into memory.", hand: 3, memory: 0, power: 2 },
  { title: "Resolve the Melody", text: "Both cards are face down in memory. Activating a Melody raised Gusty Fan’s power by 2. You skip the optional Song this time. Where does Opening Refrain put the top card of your deck?", choices: ["Into memory", "Into my hand"], correct: 0, hint: "Read the first sentence. This draw goes straight into memory.", hand: 0, memory: 2, power: 4 },
  { title: "Attack their champion", text: "Opening Refrain resolved. Rest Gusty Fan to attack. Your opponent has no response. How much damage does their champion take?", choices: ["2 damage", "4 damage"], correct: 1, hint: "Start with the sword value and add the Melody bonus.", hand: 0, memory: 3, power: 4 },
];

function Practice() {
  const [index, setIndex] = useState(0);
  const [retry, setRetry] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = steps[index];
  const board = step ?? steps[steps.length - 1];
  function go(next: number) {
    setRetry(false);
    setIndex(next);
    heading.current?.focus();
  }
  return <div className="grid items-center gap-4 sm:grid-cols-2">
    <div className="grid grid-cols-2 gap-2"><PrintedCard kind="action" /><PrintedCard kind="ally" /></div>
    <div className="space-y-3" aria-live="polite">
      <p className="text-sm font-semibold text-ctp-blue">{step ? `Play ${index + 1} of 3` : "Turn complete"} · Hand {board.hand} · Memory {board.memory} · Power {board.power}</p>
      <h2 tabIndex={-1} ref={heading} className="text-xl font-bold">{step?.title ?? "4 damage dealt"}</h2>
      <p className="leading-6 text-ctp-subtext1">{step?.text ?? "Gusty Fan is rested. Its 2 power plus 2 from the Melody dealt 4 damage. The bonus ends this turn. The damage stays on their champion."}</p>
      {step ? step.choices.map((choice, i) => <Button key={choice} className="w-full" onClick={() => i === step.correct ? go(index + 1) : setRetry(true)}>{choice}</Button>)
        : <Button variant="primary" onClick={() => go(0)}>Play again</Button>}
      {retry && <p className="text-sm text-ctp-yellow">{step.hint}</p>}
    </div>
  </div>;
}

export default function LearnToPlay() {
  useDocumentTitle("Learn to play Grand Archive with Casella");
  const [params, setParams] = useSearchParams();
  const active = tabs.find(tab => tab.key === params.get("view"))?.key ?? "champion";
  const top = useRef<HTMLDivElement>(null);
  function change(view: View) {
    setParams({ view }, { replace: true, preventScrollReset: true });
  }
  return <PageLayout width="standard">
    <PageHeader eyebrow="Casella · Re:Collection" title="Learn to play Grand Archive"
      description="Defeat your opponent’s champion before they defeat yours. Explore the markings on three cards, then use them in a practice turn." />
    <div ref={top} className="scroll-mt-20">
      <Tabs baseId="casella" label="Explore cards or practice" wrap tabs={tabs} active={active} onChange={change} />
      {tabs.map(({ key }, i) => <TabPanel key={key} baseId="casella" tab={key} active={active} keepMounted className="mt-4">
        <Panel>{key === "practice" ? <Practice /> : <Anatomy kind={key} advance={() => {
          change(tabs[i + 1].key);
          top.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[i + 1]?.focus();
          top.current?.scrollIntoView({ block: "start" });
        }} />}</Panel>
      </TabPanel>)}
    </div>
  </PageLayout>;
}
