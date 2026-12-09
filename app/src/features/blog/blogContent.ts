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
