import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import Panel from "../../components/ui/Panel";
import ExampleCard from "./ExampleCard";
import { secondTurnPath } from "./secondTurn";
import { firstGameSteps, newFirstGame, readFirstGame, reserveCards, saveFirstGame, type FirstGameProgress } from "./firstGame";

const linkClass = "inline-flex min-h-control items-center rounded-lg px-3 text-sm font-semibold text-ctp-blue hover:bg-ctp-blue/10 focus-visible:outline-2 focus-visible:outline-ctp-blue";

export default function FirstGameWalkthrough() {
  const [progress, setProgress] = useState(readFirstGame);
  const [hint, setHint] = useState("");
  const [saveFailed, setSaveFailed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const step = firstGameSteps[progress.step];

  function passed(id: string) {
    return progress.step > firstGameSteps.findIndex(item => item.id === id);
  }

  const hand = passed("opening") ? 7 + Number(passed("draw")) - 2 * Number(passed("reserve")) : 0;
  const damage = Number(passed("damage"));
  const allyState = passed("attack") ? "Rested" : passed("resolve") ? "Awake" : passed("reserve") ? "On stack" : null;

  useEffect(() => { heading.current?.focus(); }, [progress.step]);

  function update(next: FirstGameProgress) {
    setProgress(next);
    setHint("");
    setSaveFailed(!saveFirstGame(next));
  }

  function advance(reserved = progress.reserved) {
    const nextStep = progress.step + 1;
    update({ step: nextStep, reserved });
  }

  return <>
    <PageHeader title="Your first game" actions={<Link to="/learn" className={linkClass}>Learning path</Link>} />
    {saveFailed && <p role="status" className="mb-3 text-sm text-ctp-yellow">Progress couldn’t be saved to this browser.</p>}
    <Panel tone={step ? "default" : "success"} className="space-y-4">
      <div>
        <p className="mb-1 text-sm font-semibold">{step ? `Step ${progress.step + 1} of ${firstGameSteps.length} · ${step.phase}` : "Walkthrough complete"}</p>
        <progress aria-label="Walkthrough progress" max={firstGameSteps.length} value={progress.step} className="block h-2 w-full accent-ctp-blue" />
      </div>
      {passed("spirits") && <dl aria-label="Practice board" className="flex flex-wrap gap-x-5 gap-y-1 rounded-lg bg-ctp-surface0 px-3 py-2 text-sm">
        <div><dt className="inline text-ctp-subtext1">Hand </dt><dd className="inline font-semibold">{hand}</dd></div>
        <div><dt className="inline text-ctp-subtext1">Memory </dt><dd className="inline font-semibold">{progress.reserved ? 1 : 0}</dd></div>
        {allyState && <div><dt className="inline text-ctp-subtext1">Droid </dt><dd className="inline font-semibold">{allyState}</dd></div>}
        <div><dt className="inline text-ctp-subtext1">Opponent damage </dt><dd className="inline font-semibold">{damage}</dd></div>
      </dl>}
      {step ? <>
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">{step.title}</h2>
        {step.cards && <div className="grid max-w-64 grid-cols-2 gap-3">
          {step.cards.map(name => <ExampleCard key={name} name={name} />)}
        </div>}
        <p className="text-sm leading-6 text-ctp-subtext1">{step.instruction}</p>
        <div className="flex flex-wrap gap-2">
          {step.action
            ? <Button variant="primary" onClick={() => advance()}>{step.action}</Button>
            : reserveCards.map(card => <Button key={card} onClick={() => advance(card)}>Reserve {card}</Button>)}
          {step.alternatives?.map(choice => <Button key={choice.label} onClick={() => setHint(choice.hint)}>{choice.label}</Button>)}
        </div>
        {hint && <p role="status" className="rounded-lg bg-ctp-yellow/10 p-3 text-sm text-ctp-yellow">{hint}</p>}
      </> : <>
        <h2 ref={heading} tabIndex={-1} className="text-xl font-bold">First turn complete</h2>
        <p className="text-sm leading-6">You played Delivery Droid, reserved {progress.reserved}, and dealt 1 damage to the opposing champion.</p>
        <div className="flex flex-wrap gap-2">
          <Link to={secondTurnPath} state={{ firstReserve: progress.reserved }} className={linkClass}>Practice your second turn</Link>
          <Button onClick={() => update(newFirstGame())}>Play again</Button>
        </div>
      </>}
    </Panel>
  </>;
}
