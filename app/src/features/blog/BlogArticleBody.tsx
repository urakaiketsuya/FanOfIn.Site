import { Link } from "react-router-dom";
import CardArtTile from "../../components/CardArtTile";
import DeckPreviewCard from "../../components/DeckPreviewCard";
import { useCardsByNames } from "../events/useCardsByNames";
import { blogBlocks, renderBlogMarkdown } from "./blogContent";

function Markdown({ source }: { source: string }) {
  return <div className="space-y-4 [&_a]:text-ctp-blue [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-7 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:text-xl [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6"
    dangerouslySetInnerHTML={{ __html: renderBlogMarkdown(source) }} />;
}

function CardCallout({ title, path, markdown }: { title: string; path: string; markdown: string }) {
  const card = useCardsByNames([title]).get(title);
  return <aside className="grid grid-cols-[5rem_minmax(0,1fr)] items-start gap-4 rounded-xl border border-ctp-surface1 bg-ctp-mantle p-3 sm:grid-cols-[7rem_minmax(0,1fr)] sm:p-4">
    <CardArtTile card={card} name={title} />
    <div>
      <Link to={path} className="inline-flex min-h-control items-center rounded text-lg font-semibold text-ctp-blue hover:underline focus-visible:outline-2">{title}</Link>
      <Markdown source={markdown} />
    </div>
  </aside>;
}

export default function BlogArticleBody({ source }: { source: string }) {
  return <div className="mt-7 space-y-5 break-words border-t border-ctp-surface1 pt-6 leading-relaxed">
    {blogBlocks(source).map((block, index) => {
      if (block.kind === "markdown") return <Markdown key={index} source={block.markdown} />;
      if (block.kind === "card") return <CardCallout key={index} {...block} />;
      return <DeckPreviewCard key={index} presentation="cover" model={{
        id: block.path,
        title: block.title,
        decklist: null,
        championName: block.champion,
        source: { kind: "event", label: "Tournament deck" },
        metadata: <Markdown source={block.markdown} />,
      }} view={{ to: block.path }} />;
    })}
  </div>;
}
