import { useEffect, useMemo, useState } from "react";
import { SECRET_CHAMPION_SOCIAL, SECRET_CHAMPIONS, secretDeckChampion, type AccountUser, type SavedDeck } from "@gatcg/shared";
import { Link } from "react-router-dom";
import ChampionMessage from "../components/ChampionMessage";
import { cardImagePath } from "../lib/previewCards";
import { gatcgApi } from "../lib/api/client";
import { readNewDeckDraft } from "../features/account/newDeckDraft";
import { parseDecklist } from "../features/compare/parseDecklist";
import Button from "../components/ui/Button";
import { accountApi } from "../lib/accountApi";
import { useCardsByNames } from "../features/events/useCardsByNames";
import { useChampionCardImages } from "../features/players/useChampionCardImages";
import { findDeckChampionName } from "../lib/ttsExport";

/** Mounted by account ID so a changed session never displays another account's deck. */
export default function HomeReturnDeck({ user }: { user: AccountUser }) {
  const [draft] = useState(() => {
    try {
      const saved = readNewDeckDraft(localStorage, user.id);
      return saved && (saved.deckText.trim() || saved.maybeboardText.trim() || saved.title !== "Untitled deck") ? saved : null;
    } catch { return null; }
  });
  const draftDecklist = useMemo(() => draft ? parseDecklist(draft.deckText).decklist : undefined, [draft]);
  const [result, setResult] = useState<{ deck: SavedDeck | null } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (draft) return;
    let active = true;
    void accountApi.decks().then(({ decks }) => {
      if (active) setResult({ deck: [...decks].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || a.id.localeCompare(b.id))[0] ?? null });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [user.id, attempt, draft]);
  const deck = result?.deck;
  const decklist = draftDecklist ?? deck?.decklist;
  const secret = decklist ? secretDeckChampion(decklist) : undefined;
  const secretCardName = secret ? SECRET_CHAMPIONS[secret] : undefined;
  const cards = useCardsByNames(secretCardName ? [secretCardName] : decklist?.material.map(line => line.card) ?? []);
  const champion = secretCardName ?? (decklist ? findDeckChampionName(decklist.material, cards) : null) ?? deck?.championName;
  const fallbackName = secretCardName ? undefined : deck?.championName;
  const representatives = useChampionCardImages(fallbackName ? [fallbackName] : []);
  const card = (champion ? cards.get(champion) : undefined) ?? (fallbackName ? representatives.get(fallbackName) : undefined);
  const image = secret ? SECRET_CHAMPION_SOCIAL[secret].path : cardImagePath(card);
  return <section aria-label="Continue your deck" className="mb-6 rounded-2xl border border-ctp-surface1 bg-ctp-mantle p-4">
    <p className="break-words text-sm text-ctp-subtext1">Welcome back, {user.displayName}</p>
    {draft ? <ChampionMessage speaker={secret ?? champion?.split(",")[0].trim() ?? "Beatrice"} imageUrl={image ? gatcgApi.imageUrl(image) : undefined} className="mt-3" action={{ label: "Resume draft", to: "/decks/new" }}>
      Ready to pick up <strong>{draft.title}</strong>? Your draft is saved on this device.
    </ChampionMessage> : deck ? <ChampionMessage speaker={secret ?? champion?.split(",")[0].trim() ?? "Beatrice"} imageUrl={image ? gatcgApi.imageUrl(image) : undefined} className="mt-3" action={{ label: "Continue editing", to: `/decks/${encodeURIComponent(deck.id)}?tab=decklist`, state: { edit: true } }}>
      Ready to pick up <strong>{deck.title}</strong> where you left off?
    </ChampionMessage> : error ? <div className="mt-2 flex flex-wrap items-center gap-3"><p role="alert">Your latest deck could not load.</p><Button onClick={() => { setError(false); setAttempt(value => value + 1); }}>Retry latest deck</Button><Link to="/decks/edit" className="inline-flex min-h-12 items-center text-ctp-blue">My decks →</Link></div> : result ? <Link to="/decks/new" className="inline-flex min-h-12 items-center font-semibold text-ctp-blue">Create your first deck →</Link> : <p role="status" className="mt-2 text-sm text-ctp-subtext1">Loading your latest deck…</p>}
  </section>;
}
