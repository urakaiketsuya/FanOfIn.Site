import { useLocation, useNavigate } from "react-router-dom";
import { CARD_RESULTS_TURNS, type Card } from "@gatcg/shared";

export function useCardResultsNavigation(cardsByName: ReadonlyMap<string, Card>) {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  function update(values: Record<string, string | null>, replace = false) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(values)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const query = next.toString();
    if (query !== params.toString()) navigate({ pathname, search: query, hash }, { replace, preventScrollReset: true });
  }
  const rawTurn = Number(params.get("turn"));
  return {
    selection: params.get("card"),
    results: params.get("results") === "1",
    turn: Number.isInteger(rawTurn) && rawTurn >= 1 && rawTurn <= CARD_RESULTS_TURNS ? rawTurn : 3,
    open: (name: string) => update({ card: cardsByName.get(name)?.slug ?? name, turn: "3" }),
    close: () => update({ card: null, turn: null }, true),
    selectTurn: (turn: number) => update({ turn: String(turn) }, true),
    showResults: (show: boolean) => update({ results: show ? "1" : null }),
  };
}

