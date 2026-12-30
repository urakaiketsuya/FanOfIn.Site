import CardImage from '../../components/CardImage';

export default function ArtTagIcon({ tag, image }: { tag: string; image?: string }) {
  const initials = tag.split(' ').slice(0, 2).map(word => word[0]).join('').toUpperCase();
  return <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-ctp-surface0 text-xs font-bold text-ctp-lavender ring-1 ring-ctp-surface2">
    {image ? <CardImage image={image} alt={initials} className="size-full object-cover object-top [&:is(img)]:origin-[50%_24%] [&:is(img)]:scale-[1.7]" /> : initials}
  </span>;
}
