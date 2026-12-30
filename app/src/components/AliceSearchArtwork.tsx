import type { ReactNode } from "react";
import { CHARACTER_CUTOUTS } from "../features/products/characterArt";

export default function AliceSearchArtwork({ children, className = "", reserveSpace = false }: {
  children: ReactNode;
  className?: string;
  reserveSpace?: boolean;
}) {
  return <span className={`block min-w-0 ${reserveSpace ? "pt-6" : ""} ${className}`}>
    <span className="relative block min-w-0 w-full [&>input]:mt-0 [&>input]:block [&>input]:w-full">
      {children}
      <span aria-hidden="true" data-component="AliceSearchArtwork" className="pointer-events-none absolute bottom-full end-0 -mb-px h-[23px] w-[116px] select-none overflow-hidden">
        <img src={CHARACTER_CUTOUTS["Alice, Whim's Monarch"]} alt="" width={271} height={380} className="block h-auto w-full" />
      </span>
    </span>
  </span>;
}
