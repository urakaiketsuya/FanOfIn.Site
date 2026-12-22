import { useState } from "react";
import { gatcgApi } from "../../lib/api/client";
import { cutoutsForChampion } from "../products/characterArt";

export type Banner = { tall?: string; wide?: string };

export default function StoryArt({
  champion,
  banners,
  step,
}: {
  champion?: string;
  banners?: Banner[];
  step: number;
}) {
  const cuts = champion ? cutoutsForChampion(champion) : [];
  const cut = cuts.length ? cuts[step % cuts.length] : undefined;
  const banner = banners?.length ? banners[step % banners.length] : undefined;
  const src =
    cut?.image || (banner && gatcgApi.imageUrl(banner.tall || banner.wide!));
  const [failed, setFailed] = useState(false);
  return (
    <div className="rw-art" aria-hidden="true">
      <div className="rw-sun" />
      <div className="rw-rings">
        {Array.from({ length: 9 }, (_, i) => (
          <i
            key={i}
            style={{
              inset: i * 3 + "%",
              transform: "rotate(" + i * 8 + "deg)",
            }}
          />
        ))}
      </div>
      {src && !failed && (
        <picture className={cut ? "rw-figure" : "rw-banner"}>
          {!cut && banner?.wide && (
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
