import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/json-ld";
import { SiteShell } from "@/components/site-shell";
import { findPost } from "@/lib/blog";
import { blogSignedIn, formatPostDate } from "@/lib/blog-page";
import { articleJsonLd, breadcrumbJsonLd, faqJsonLd, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = findPost((await params).slug);
  if (!post) return { title: "Not found · ProcureAI", robots: { index: false } };
  const base = pageMetadata({ path: `/blog/${post.slug}`, title: `${post.title} · ProcureAI`, description: post.description });
  return {
    ...base,
    openGraph: { ...base.openGraph, type: "article", publishedTime: `${post.date}T09:00:00+01:00`, ...(post.author ? { authors: [post.author] } : {}) },
    ...(post.author ? { authors: [{ name: post.author }] } : {}),
    ...(post.keyword ? { keywords: [post.keyword] } : {}),
  };
}

export default async function BlogPost({ params }: Props) {
  const post = findPost((await params).slug);
  if (!post) notFound();
  const path = `/blog/${post.slug}`;
  const signedIn = await blogSignedIn();
  return (
    <SiteShell signedIn={signedIn}>
      <JsonLd
        data={[
          articleJsonLd({ path, headline: post.title, description: post.description, datePublished: post.date, dateModified: post.date, ...(post.author ? { authorName: post.author } : {}) }),
          breadcrumbJsonLd([
            { name: "Blog", path: "/blog" },
            { name: post.title, path },
          ]),
          ...(post.faq.length ? [faqJsonLd(post.faq)] : []),
        ]}
      />
      <article className="account-narrow legal blog">
        <nav aria-label="Breadcrumb" className="note" style={{ marginTop: 0 }}>
          <Link href="/blog">Blog</Link>
        </nav>
        <h1 className="account-title">{post.title}</h1>
        <p className="note blog-date">
          <time dateTime={post.date}>{formatPostDate(post.date)}</time>
          {post.author ? ` · ${post.author}` : ""}
        </p>
        {/* The HTML is built by lib/blog.ts from the markdown: raw HTML escaped, link and image addresses limited to safe ones. */}
        <div className="blog-body" dangerouslySetInnerHTML={{ __html: post.html }} />
        <aside className="blog-cta" aria-label="Join ProcureAI">
          <h2>Join ProcureAI while we launch</h2>
          <p>
            ProcureAI is still in testing, so payments run in a sandbox and no real money moves yet. Joining is free, and you will hear first when real
            purchases open.
          </p>
          <p>
            <Link href="/signup" className="btn btn-sm">
              Join free
            </Link>
          </p>
          <p>
            Sell to businesses or shoppers? The first 100 vendors to register become <Link href="/vendors/join">Founding Vendors</Link>, with a permanent
            badge on their profile.
          </p>
        </aside>
      </article>
    </SiteShell>
  );
}
