import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { CARD_TAG_CATEGORIES, cardTagCategory } from "@gatcg/shared";
import DisclosureChevron from "../../components/DisclosureChevron";
import { tagGalleryUrl } from "./tagUi";
import { useCardTags } from "./cardTags";

export default function CardCommunityTags({ cardUuid, editionUuid }: { cardUuid: string; editionUuid?: string }) {
  const { data, lookup, status, local } = useCardTags();
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const names = [...lookup?.cards.get(cardUuid) ?? []].sort((a, b) => a.localeCompare(b));
  const editionTags = editionUuid ? lookup?.editions.get(editionUuid) : undefined;
  return <section className="mt-2 border-t border-ctp-surface1">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <h2 className="grow">
        <button type="button" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(value => !value)}
          className="flex min-h-12 w-full items-center gap-2 rounded-lg px-2 text-sm font-medium text-ctp-subtext1 hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-ctp-blue">
          Community tags {data && <span>({names.length})</span>}
          <DisclosureChevron className={expanded ? "rotate-180" : ""} />
        </button>
      </h2>
      <Link className="inline-flex min-h-12 items-center rounded-lg px-2 text-sm font-medium text-ctp-blue hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-ctp-blue"
        to={`/cards/tagging?${new URLSearchParams({ card: cardUuid, ...(editionUuid ? { edition: editionUuid } : {}) })}`}><span aria-hidden="true">＋</span>Suggest tags</Link>
    </div>
    {local.isError && <p role="status" className="text-sm">Local contributions unavailable; showing imported tags.</p>}
    {!data && <p role="status" className="text-sm text-ctp-subtext0">{status.phase === "error" ? <>Community tags unavailable. <button type="button" onClick={status.retry} className="min-h-12 px-3 text-ctp-blue focus-visible:outline-2">Retry tags</button></> : "Loading community tags…"}</p>}
    <div id={id} hidden={!expanded} className="px-2 pb-2">
      {data && <>
        <p className="mb-2 text-xs text-ctp-subtext0">
          Tags from <a href={data.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center text-ctp-blue underline">silvie.gg Art Tagger</a> and local contributors cover all printings. Most imported tags are unreviewed.
        </p>
        {names.length === 0 && <p className="text-sm text-ctp-subtext0">No community tags yet.</p>}
        {CARD_TAG_CATEGORIES.map(category => {
          const tags = names.filter(name => cardTagCategory(name) === category);
          return tags.length > 0 && <div key={category} className="mt-3">
            <h3 className="mb-2 text-xs font-semibold text-ctp-subtext0">{category}</h3>
            <div className="flex flex-wrap gap-2">{tags.map(name => <Link key={name} to={tagGalleryUrl(name)} className="flex min-h-12 min-w-12 max-w-full flex-col justify-center rounded-xl border border-ctp-surface2 px-3 py-2 text-sm text-ctp-blue transition-all duration-200 hover:-translate-y-0.5 hover:bg-ctp-surface0 hover:shadow-md active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-ctp-blue">
              <span className="break-words">{name}</span>
              {!editionTags?.has(name) && <span className="text-xs text-ctp-subtext0">Other printing</span>}
            </Link>)}</div>
          </div>;
        })}
      </>}
    </div>
  </section>;
}
