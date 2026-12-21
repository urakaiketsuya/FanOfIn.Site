import { NavLink } from "react-router-dom";
import { championNameToSlug } from "../../lib/championSlug";

export default function ChampionPageLinks({ championName }: { championName: string }) {
  const overview = `/champions/${championNameToSlug(championName)}`;
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex min-h-control items-center border-b-2 px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue ${isActive ? "border-ctp-text font-semibold text-ctp-text" : "border-transparent font-medium text-ctp-subtext0 hover:text-ctp-text"}`;
  return <nav aria-label="Champion pages" className="my-4 flex flex-wrap gap-2 border-b border-ctp-surface0">
    <NavLink end to={overview} className={linkClass}>Overview</NavLink>
    <NavLink end to={`${overview}/stats`} className={linkClass}>Tournament stats</NavLink>
  </nav>;
}
