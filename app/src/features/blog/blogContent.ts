import { micromark } from "micromark";
import manifest from "./posts.json";

export const blogTitle = "Blog";
export const blogDescription = "Grand Archive strategy articles and guides from Fan of Insight.";

export const blogPosts = [...manifest].sort((left, right) => right.date.localeCompare(left.date));
export type BlogPost = (typeof blogPosts)[number];

export const blogPostPath = (post: BlogPost) => `/blog/${post.slug}`;
export const blogPostImage = (post: BlogPost) => `/media/social/blog/${post.slug}.jpg`;

export function renderBlogMarkdown(markdown: string) {
  return micromark(markdown);
}

export type BlogBlock = { kind: "markdown"; markdown: string } | {
  kind: "card" | "deck";
  title: string;
  path: string;
  markdown: string;
  champion?: string;
};

// An embed uses a local Markdown link in its opening line and a closing ::: on its own line.
export function blogBlocks(source: string): BlogBlock[] {
  const blocks: BlogBlock[] = [];
  const embed = /^:::(card|deck) \[([^\]\n]+)\]\((\/(cards|decks)\/[a-z0-9-]+)\)(?: ([\w ,’'-]+))?[ \t]*\n([\s\S]*?)^:::[ \t]*$/gm;
  const markdown = source.replaceAll("\r\n", "\n");
  let offset = 0;
  for (const match of markdown.matchAll(embed)) {
    const [directive, kind, title, path, section, champion, body] = match;
    if ((kind === "card" && section !== "cards") || (kind === "deck" && section !== "decks")) continue;
    const preceding = markdown.slice(offset, match.index);
    if (preceding.trim()) blocks.push({ kind: "markdown", markdown: preceding });
    blocks.push({ kind: kind === "card" ? "card" : "deck", title, path, markdown: body.trim(), champion });
    offset = match.index + directive.length;
  }
  const remainder = markdown.slice(offset);
  if (remainder.trim()) blocks.push({ kind: "markdown", markdown: remainder });
  return blocks;
}

export function renderBlogArticle(source: string) {
  return blogBlocks(source).map(block => {
    if (block.kind === "markdown") return renderBlogMarkdown(block.markdown);
    return `<aside class="result">${renderBlogMarkdown(`### [${block.title}](${block.path})\n\n${block.markdown}`)}</aside>`;
  }).join("\n");
}
