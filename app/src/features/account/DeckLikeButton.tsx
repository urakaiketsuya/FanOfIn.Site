import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../../components/ui/toast/ToastContext";
import { accountApi, AccountApiError } from "../../lib/accountApi";

export default function DeckLikeButton({ slug, count, liked: initialLiked, variant = "outline" }: { slug: string; count: number; liked?: boolean; variant?: "outline" | "quiet" }) {
  const [result, setResult] = useState<{ liked: boolean; likeCount: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const navigate = useNavigate();
  const { notify } = useToast();
  const liked = result?.liked ?? initialLiked;
  const likeCount = result?.likeCount ?? count;

  async function toggle() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    try {
      const current = liked ?? (await accountApi.deckSocial(slug)).liked;
      setResult(await accountApi.likeDeck(slug, !current));
    } catch (reason) {
      if (reason instanceof AccountApiError && reason.status === 401) {
        notify({ message: "Sign in to like decks.", key: "deck-like-sign-in" });
        navigate("/account");
      } else {
        notify({ tone: "error", message: "Could not update your like. Please try again.", key: "deck-like-error" });
      }
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const appearance = variant === "quiet"
    ? `px-2.5 hover:bg-ctp-mantle ${liked ? "text-ctp-pink" : "text-ctp-text"}`
    : `border px-3 hover:border-ctp-pink ${liked ? "border-ctp-pink bg-ctp-pink/10 text-ctp-pink" : "border-ctp-surface1 text-ctp-text"}`;

  return <button type="button" aria-label={`Like deck, ${likeCount} ${likeCount === 1 ? "like" : "likes"}`} aria-pressed={liked} disabled={busy} onClick={() => void toggle()} className={`inline-flex min-h-control items-center gap-2 rounded-lg text-sm font-medium hover:text-ctp-pink disabled:opacity-50 ${appearance}`}>
    <span aria-hidden="true">{liked ? "♥" : "♡"}</span> Like <span className="tabular-nums">{likeCount}</span>
  </button>;
}
