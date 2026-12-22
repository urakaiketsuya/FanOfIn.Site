import { useState } from "react";
import { gatcgApi } from "../../lib/api/client";
import { CHARACTER_CUTOUTS, cutoutsForChampion } from "../products/characterArt";

export type Banner = { tall?: string; wide?: string };

export default function StoryArt({
  roster,
  artwork,
  featured,
  seed,
  step,
}: {
  roster: string[];
  artwork?: Record<string, Banner[]>;
  featured?: string;
  seed: number;
  step: number;
}) {
  // Visit each registered champion before cycling through alternate prints.
  const groups = roster.map(cutoutsForChampion);
  const prints = groups.flatMap((cuts, i) =>
    cuts.map((cut, j) => ({ ...cut, order: j * groups.length + i })),
  ).sort((a, b) => a.order - b.order);
  const banners = roster.flatMap((name) => artwork?.[name] ?? []);
  const focus = featured && artwork?.[featured];
  const options = focus || banners;
  const bannerIndex = Math.floor(step / 2);
  const banner = options[(seed + bannerIndex) % options.length];
  const [failed, setFailed] = useState(false);
  const local = featured && CHARACTER_CUTOUTS[featured];
  const featuredCuts = featured ? cutoutsForChampion(featured) : [];
  const preferred = featuredCuts[1] ?? featuredCuts[0];
  const useBanner = !failed && banner && !local &&
    (focus
      ? !preferred || featuredCuts.length === 1
      : bannerIndex < options.length && step % 2 === (prints.length ? 1 : 0));
  // Fill short rosters with distinct media-kit illustrations, even offline.
  const extras = Object.values(CHARACTER_CUTOUTS).filter(
    (url) => !prints.some((p) => p.image === url),
  );
  // Reserve the second print for the top champion reveal.
  const rotation = prints.filter((p) => p.image !== groups[0]?.[1]?.image);
  const cut = local || preferred?.image || rotation[step]?.image ||
    extras[(seed + step) % extras.length];
  const src = useBanner ? gatcgApi.imageUrl(banner.tall || banner.wide!) : cut;
  return (
    <div className="rw-art" aria-hidden="true">
      <div className="rw-sun" />
      <div className="rw-rings">
        {Array.from({ length: 3 }, (_, i) => (
          <i
            key={i}
            style={{
              inset: i * 3 + "%",
              transform: "rotate(" + i * 8 + "deg)",
            }}
          />
        ))}
      </div>
      {src && (
        <picture className={useBanner ? "rw-banner" : "rw-figure"}>
          {useBanner && banner?.wide && (
            <source
              media="(orientation: landscape)"
              srcSet={gatcgApi.imageUrl(banner.wide)}
            />
          )}
          <img
            src={src}
            alt=""
            fetchPriority="high"
            onError={() => setFailed(true)}
          />
        </picture>
      )}
      <div className="rw-shade" />
      <div className="rw-wipe" />
    </div>
  );
}
