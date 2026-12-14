import type { Card } from "@gatcg/shared";
import Section from "../../components/ui/Section";

export default function CardRulings({ card }: { card: Card }) {
  if (!card.rule?.length) return null;

  return (
    <Section className="mt-4" heading="compact" title="Official rulings & errata">
      <ul className="space-y-2">
        {card.rule.map(({ title, date_added, description }, index) => (
          <li key={index} className="wrap-break-word rounded-xl bg-ctp-base/60 p-3 text-sm">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              {title && <strong className="font-semibold text-ctp-text">{title}</strong>}
              <time dateTime={date_added} className="text-xs text-ctp-subtext0">
                {new Date(date_added).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" })}
              </time>
            </div>
            <p className="mt-1 whitespace-pre-line text-ctp-text">{description}</p>
          </li>
        ))}
      </ul>
      <a
        href={`https://index.gatcg.com/card/${encodeURIComponent(card.slug)}`}
        className="inline-flex min-h-12 items-center rounded-md px-2 text-sm text-ctp-blue underline focus-visible:outline-2"
      >
        View on the official Index
      </a>
    </Section>
  );
}
