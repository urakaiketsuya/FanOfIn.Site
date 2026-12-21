import { Link, useParams } from "react-router-dom";
import BlogArticleBody from "./BlogArticleBody";
import PageLayout from "../../components/layout/PageLayout";
import { useDocumentTitle } from "../../lib/useDocumentTitle";
import { blogDescription, blogPostImage, blogPostPath, blogPosts, blogTitle, type BlogPost } from "./blogContent";

const markdown = import.meta.glob<string>("./posts/*.md", { eager: true, import: "default", query: "?raw" });
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "long", timeZone: "UTC" });

function Byline({ post }: { post: BlogPost }) {
  return <p className="text-sm text-ctp-subtext1">
    {post.author} <span aria-hidden="true">·</span> <time dateTime={post.date}>{dateFormat.format(new Date(post.date))}</time>
  </p>;
}

export default function BlogPage() {
  const { slug } = useParams();
  const post = blogPosts.find(entry => entry.slug === slug);
  const source = post && markdown[`./posts/${post.slug}.md`];
  useDocumentTitle(
    post?.title ?? (slug ? "Article not found" : blogTitle),
    post?.description ?? blogDescription,
    post ? blogPostPath(post) : undefined,
    post ? { src: new URL(blogPostImage(post), "https://fanofin.site").href, alt: post.title } : undefined,
  );

  if (slug) return <PageLayout>
    <Link to="/blog" className="inline-flex min-h-control items-center rounded text-sm text-ctp-blue hover:underline focus-visible:outline-2">← All articles</Link>
    {post && source ? <article>
      <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">{post.title}</h1>
      <p className="mb-3 mt-4 text-lg text-ctp-subtext1">{post.description}</p>
      <Byline post={post} />
      <BlogArticleBody source={source} />
    </article> : <h1 className="mt-3 text-3xl font-semibold">Article not found</h1>}
  </PageLayout>;

  return <PageLayout>
    <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">{blogTitle}</h1>
    <p className="mt-3 text-ctp-subtext1">{blogDescription}</p>
    {blogPosts.length ? <ul className="mt-7 divide-y divide-ctp-surface1 border-y border-ctp-surface1">
      {blogPosts.map(entry => <li key={entry.slug}>
        <Link to={blogPostPath(entry)} className="block rounded px-2 py-4 hover:bg-ctp-mantle focus-visible:outline-2 focus-visible:outline-ctp-blue">
          <h2 className="mb-1 text-2xl font-semibold text-ctp-blue">{entry.title}</h2>
          <p className="mb-2">{entry.description}</p>
          <Byline post={entry} />
        </Link>
      </li>)}
    </ul> : <p className="mt-6 text-ctp-subtext1">No articles have been published yet.</p>}
  </PageLayout>;
}
