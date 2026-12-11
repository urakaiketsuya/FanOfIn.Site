import { EVENT_CATEGORY_LABELS, EVENT_CATEGORY_ORDER } from '@gatcg/shared';
import DisclosureChevron from '../../components/DisclosureChevron';
import Button from '../../components/ui/Button';

export default function EventTierFilter({ eventTiers, onEventTiersChange }: {
  eventTiers: string[];
  onEventTiersChange: (tiers: string[]) => void;
}) {
  const tierSummary = eventTiers.length
    ? eventTiers.map(tier => EVENT_CATEGORY_LABELS[tier]).join(', ')
    : 'All event tiers';
  return (
    <details className="group min-w-0 rounded-lg border border-ctp-surface1 bg-ctp-base">
      <summary className="flex min-h-control cursor-pointer list-none items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-ctp-blue [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className="block font-semibold">Event tiers</span>
          <span className="block break-words text-ctp-subtext1">{tierSummary}</span>
        </span>
        <DisclosureChevron className="group-open:rotate-180" />
      </summary>
      <div className="border-t border-ctp-surface1 p-2">
        <fieldset>
          <legend className="sr-only">Event tiers</legend>
          {EVENT_CATEGORY_ORDER.map(tier => {
            const checked = eventTiers.includes(tier);
            return (
              <label key={tier} className="flex min-h-control cursor-pointer items-center gap-3 rounded px-3 text-sm hover:bg-ctp-mantle">
                <input
                  type="checkbox"
                  checked={checked}
                  className="size-5 accent-ctp-blue focus-visible:outline-2 focus-visible:outline-ctp-blue"
                  onChange={event => onEventTiersChange(event.target.checked
                    ? [...eventTiers, tier]
                    : eventTiers.filter(selected => selected !== tier))}
                />
                {EVENT_CATEGORY_LABELS[tier]}
              </label>
            );
          })}
        </fieldset>
        <Button variant="ghost" aria-disabled={eventTiers.length === 0} onClick={() => {
          if (eventTiers.length) onEventTiersChange([]);
        }}>Reset to all tiers</Button>
      </div>
    </details>
  );
}
