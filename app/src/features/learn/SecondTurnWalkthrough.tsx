import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import Panel from "../../components/ui/Panel";
import ExampleCard from "./ExampleCard";
import { reserveCards } from "./firstGame";
import { advanceSecondTurn, levelOneChampion, newSecondTurn, readSecondTurn, saveSecondTurn, secondTurnBoard, secondTurnLength, secondTurnStep, type SecondTurnProgress } from "./secondTurn";

const linkClass = "inline-flex min-h-control items-center rounded-lg px-3 text-sm font-semibold text-ctp-blue hover:bg-ctp-blue/10 focus-visible:outline-2 focus-visible:outline-ctp-blue";

export default function SecondTurnWalkthrough() {
  const location = useLocation();
  const firstReserve = reserveCards.find(card => card === location.state?.firstReserve);
  const [progress, setProgress] = useState(() => readSecondTurn(firstReserve));
  const [hint, setHint] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = secondTurnStep(progress);
  const board = secondTurnBoard(progress);
  const cards = step?.cards ?? [levelOneChampion];
  const wrong = step?.wrong;

  useEffect(() => { heading.current?.focus(); }, [progress.step]);

  function update(next: SecondTurnProgress) {
    setProgress(next);
    setHint("");
    setSaveFailed(!saveSecondTurn(next));
  }

  return <>
    <PageHeader title="Your second turn" actions={<Link to="/learn" className={linkClass}>Learning path</Link>} />
    {saveFailed && <p role="status" className="mb-3 text-sm text-ctp-yellow">Progress couldn’t be saved to this browser.</p>}
    <Panel tone={step ? "default" : "success"} className="space-y-4">
      <div>
        <p className="mb-1 text-sm font-semibold">{step ? `Step ${progress.step + 1} of ${secondTurnLength} · ${step.phase}` : "Main phase · Walkthrough complete"}</p>
        <progress aria-label="Walkthrough progress" max={secondTurnLength} value={progress.step} className="block h-2 w-full accent-ctp-blue" />
      </div>
      <dl aria-label="Practice board" className="flex flex-wrap gap-x-5 gap-y-1 rounded-lg bg-ctp-surface0 px-3 py-2 text-sm">
        {([["Hand", board.hand], ["Memory", board.memory], ["Champion", board.champion], ["Droid", board.ally]] as const).map(([label, value]) =>
          <div key={label}><dt className="inline text-ctp-subtext1">{label} </dt><dd className="inline font-semibold">{value}</dd></div>
        )}
      </dl>
      <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">{step?.title ?? "Ready for your Main Phase"}</h2>
      <div className="grid max-w-72 grid-cols-2 gap-3">
        {cards.map(name => <ExampleCard key={name} name={name} />)}
      </div>
      {progress.banished && <p className="text-sm">Banished <strong>{progress.banished}</strong></p>}
      {board.returned && <p className="text-sm">Recollected <strong>{board.returned}</strong></p>}
      {step ? <>
        <p className="text-sm leading-6 text-ctp-subtext1">{step.instruction}</p>
        {progress.step === 0 && <p className="text-sm text-ctp-subtext1">{progress.firstReserve} is already in memory. Reserve {board.extraReserve} to pay for Aenean Ward.</p>}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => update(advanceSecondTurn(progress))}>{step.action}</Button>
          {wrong && <Button onClick={() => setHint(wrong.hint)}>{wrong.action}</Button>}
        </div>
        {hint && <p role="status" className="rounded-lg bg-ctp-yellow/10 p-3 text-sm text-ctp-yellow">{hint}</p>}
      </> : <>
        <p className="text-sm leading-6">You leveled up to Jin, recollected your remaining memory, and drew for the turn.</p>
        <div className="flex flex-wrap gap-2">
          <Link to="/learn?lesson=costs" className={linkClass}>Practice reserve and memory</Link>
          <Button onClick={() => update(newSecondTurn(firstReserve ?? progress.firstReserve))}>Play again</Button>
        </div>
      </>}
    </Panel>
  </>;
}
