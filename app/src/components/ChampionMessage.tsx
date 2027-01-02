import { useState, type ReactNode } from "react";
import { Link, type LinkProps } from "react-router-dom";
import { gatcgApi } from "../lib/api/client";

// Representative card printings from the published catalog.
const portraits: Record<string, string> = {
  Ari: "/cards/images/qwwvyfjo9i.jpg",
  Lorraine: "/cards/images/OKOTXSMM5P.jpg",
  Beatrice: "/cards/images/qiH5pqCGJ7.jpg",
  Jin: "/cards/images/3z8m7n5voz.jpg",
  Silvie: "/cards/images/yeavwjn06z.jpg",
  Zander: "/cards/images/igkaejvddo.jpg",
  Rai: "/cards/images/hqq1460hsm.jpg",
  "Diao Chan": "/cards/images/ukhioaub17.jpg",
  Diana: "/cards/images/99Z26vFjSz.jpg",
  Nico: "/cards/images/tb4fr2763u.jpg",
  Merlin: "/cards/images/8asrY6g9wr.jpg",
  "Guo Jia": "/cards/images/aerw4i1s9o.jpg",
};

type Action = { label: string } & ({ onClick: () => void; disabled?: boolean; expanded?: boolean; controls?: string } | Pick<LinkProps, "to" | "state">);

export function Portrait({ speaker, src }: { speaker: string; src?: string }) {
  const [failed, setFailed] = useState(false);
  return <div aria-hidden="true" className="relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-full border border-ctp-surface2 bg-ctp-surface0 text-xs font-semibold text-ctp-subtext1">
    {src && !failed
      ? <img src={src} alt="" loading="lazy" className="absolute start-[-80%] top-[-32%] w-[260%] max-w-none" onError={() => setFailed(true)} />
      : speaker.split(/\s+/).slice(0, 2).map(word => word[0]).join("")}
  </div>;
}

export default function ChampionMessage({ speaker, imageUrl, children, action, className = "" }: {
  speaker: string;
  imageUrl?: string;
  children: ReactNode;
  action?: Action;
  className?: string;
}) {
  const portrait = Object.hasOwn(portraits, speaker) ? portraits[speaker] : undefined;
  const src = imageUrl ?? (portrait ? gatcgApi.imageUrl(portrait) : undefined);
  const actionClass = "mt-2 inline-flex min-h-12 min-w-12 items-center rounded-lg border border-ctp-surface1 px-3 text-left text-sm font-semibold text-ctp-blue hover:bg-ctp-surface0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ctp-blue disabled:opacity-50";
  return <div data-component="ChampionMessage" className={`flex min-w-0 items-start gap-3 ${className}`}>
    <Portrait key={src ?? speaker} speaker={speaker} src={src} />
    <div className="min-w-0">
      <p className="mb-1 text-sm font-semibold text-ctp-peach">{speaker}</p>
      <div className="relative rounded-xl rounded-ss-sm border border-ctp-surface1 bg-ctp-surface0 p-3 text-sm text-ctp-text before:absolute before:start-[-5px] before:top-2.5 before:size-2 before:rotate-45 before:border-b before:border-s before:border-ctp-surface1 before:bg-ctp-surface0 before:content-['']">
        <div className="relative break-words">{children}</div>
      </div>
      {action && ("onClick" in action
        ? <button type="button" className={actionClass} onClick={action.onClick} disabled={action.disabled} aria-expanded={action.expanded} aria-controls={action.controls}>{action.label}</button>
        : <Link className={actionClass} to={action.to} state={action.state}>{action.label}</Link>)}
    </div>
  </div>;
}
