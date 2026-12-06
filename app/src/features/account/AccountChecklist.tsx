import { useState } from "react";
import type { AccountUser, SavedDeck } from "@gatcg/shared";
import { Link } from "react-router-dom";
import { accountApi } from "../../lib/accountApi";
import Panel from "../../components/ui/Panel";

interface Props {
  user: AccountUser;
  decks: SavedDeck[];
}

export default function AccountChecklist({ user, decks }: Props) {
  const [dismissed, setDismissed] = useState(user.deckChecklistDismissed);
  const [reviewedDisplayName, setReviewedDisplayName] = useState(user.displayNameReviewed);
  const importedDecks = decks.some((deck) => deck.sources.some((source) => source.provider !== "manual"));
  const tasks = [
    { label: "Open your display-name settings", complete: reviewedDisplayName, to: "/account", action: "Open" },
    { label: "Import your public deck history", complete: importedDecks, to: "/decks/edit", action: "Import" },
    { label: "Create or save your first deck", complete: decks.length > 0, to: "/decks/edit", action: "Add deck" },
  ];
  const remaining = tasks.filter((task) => !task.complete).length;

  if (dismissed || remaining === 0) return null;

  return <details className="mt-4"><summary className="min-h-control cursor-pointer py-3 text-sm text-ctp-subtext1">Library setup · {remaining} optional {remaining === 1 ? "step" : "steps"}</summary><Panel data-component="AccountChecklist" tone="info" className="mt-6" aria-labelledby="account-checklist-title">
    <div className="flex items-start justify-between gap-4">
      <div><h2 id="account-checklist-title" className="font-semibold text-ctp-text">Finish setting up your deck library</h2><p className="mt-1 text-xs text-ctp-subtext1">{remaining} optional step{remaining === 1 ? "" : "s"} remaining</p></div>
      <button type="button" onClick={() => { setDismissed(true); void accountApi.updateAccountPreferences({ deckChecklistDismissed: true }).catch(() => setDismissed(false)); }} className="min-h-control min-w-control rounded px-2 text-xs text-ctp-subtext1 hover:text-ctp-text focus-visible:outline-2">Hide</button>
    </div>
    <ul className="mt-3 grid gap-2 sm:grid-cols-3">
      {tasks.map((task) => <Panel as="li" padding="sm" key={task.label} className="flex items-center justify-between gap-2 text-sm">
        <span className={task.complete ? "text-ctp-green" : "text-ctp-text"}>{task.complete ? "✓ " : "○ "}{task.label}</span>
        {!task.complete && <Link to={task.to} onClick={() => { if (task.to === "/account") { setReviewedDisplayName(true); void accountApi.updateAccountPreferences({ displayNameReviewed: true }).catch(() => setReviewedDisplayName(false)); } }} className="inline-flex min-h-control min-w-control shrink-0 items-center justify-center text-xs text-ctp-blue hover:underline">{task.action}</Link>}
      </Panel>)}
    </ul>
  </Panel></details>;
}
