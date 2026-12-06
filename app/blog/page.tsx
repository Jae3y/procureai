import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "@/components/site-shell";
import { allPosts } from "@/lib/blog";
import { blogSignedIn, formatPostDate } from "@/lib/blog-page";
import { pageMetadata } from "@/lib/seo";

// Pages render per request so the Content-Security-Policy nonce from proxy.ts applies; the posts themselves are files.
export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  path: "/blog",
  title: "Blog · ProcureAI",
  description: "Plain advice for buying from, and selling to, businesses in Nigeria: paying vendors, checking them first, and getting paid.",
});

export default async function BlogIndex() {
  const signedIn = await blogSignedIn();
  const posts = allPosts();
  return (
    <SiteShell signedIn={signedIn}>
      <div className="account-narrow blog">
        <h1 className="account-title">Blog</h1>
        <p className="note">Plain advice for buying from, and selling to, businesses in Nigeria.</p>
        {posts.length === 0 ? (
          <p className="note">Nothing here yet. The first articles are on their way.</p>
        ) : (
          <ul className="blog-list">
            {posts.map((p) => (
              <li key={p.slug}>
                <h2>
                  <Link href={`/blog/${p.slug}`}>{p.title}</Link>
                </h2>
                <p className="note blog-date">
                  <time dateTime={p.date}>{formatPostDate(p.date)}</time>
                  {p.author ? ` · ${p.author}` : ""}
                </p>
                <p>{p.description}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </SiteShell>
  );
}
