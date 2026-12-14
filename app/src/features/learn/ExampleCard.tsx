import { Link } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import { useCardsByNames } from "../events/useCardsByNames";

export default function ExampleCard({ name }: { name: string }) {
  const card = useCardsByNames([name]).get(name);
  const tile = <><CardArtTile name={name} card={card} loading="eager" /><span className="block py-2 text-sm font-medium">{name}</span></>;
  return card
    ? <Link aria-label={name} className="block rounded-md focus-visible:outline-2 focus-visible:outline-ctp-blue" to={`/cards/${card.slug}`}>{tile}</Link>
    : tile;
}
