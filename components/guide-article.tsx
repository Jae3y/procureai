import Link from "next/link";
import type { ReactNode } from "react";
import { JsonLd } from "./json-ld";
import { SiteShell } from "./site-shell";
import { CHECK_A_VENDOR, GUIDES, type Guide } from "@/lib/guides";
import { articleJsonLd, breadcrumbJsonLd } from "@/lib/seo";

/** Turns "[text](link)" into a link; everything else stays plain text. */
function withLinks(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let key = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const href = m[2] ?? "";
    parts.push(
      href.startsWith("/") ? (
        <Link key={key++} href={href}>
          {m[1]}
        </Link>
      ) : (
        <a key={key++} href={href} rel="noopener">
          {m[1]}
        </a>
      ),
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map((x) => Number.parseInt(x, 10));
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/** One guide, laid out the same way as the others: intro, numbered sections, what ProcureAI does, and more to read. */
export function GuideArticle({ guide, signedIn, graceHours }: { guide: Guide; signedIn: boolean; graceHours: number }) {
  const path = `/guides/${guide.slug}`;
  const more = [CHECK_A_VENDOR, ...GUIDES].filter((g) => g.slug !== guide.slug).slice(0, 4);
  return (
    <SiteShell signedIn={signedIn}>
      <JsonLd
        data={[
          articleJsonLd({ path, headline: guide.title, description: guide.description, datePublished: guide.published, dateModified: guide.modified }),
          breadcrumbJsonLd([
            { name: "Guides", path: "/guides" },
            { name: guide.title, path },
          ]),
        ]}
      />
      <article className="account-narrow legal">
        <nav aria-label="Breadcrumb" className="note" style={{ marginTop: 0 }}>
          <Link href="/guides">Guides</Link>
        </nav>
        <h1 className="account-title">{guide.title}</h1>
        <p className="note">
          Published <time dateTime={guide.published}>{longDate(guide.published)}</time> by ProcureAI.
        </p>
        {guide.intro.map((p) => (
          <p key={p}>{withLinks(p)}</p>
        ))}

        {guide.sections.map((s, i) => (
          <section key={s.id} aria-labelledby={s.id}>
            <h2 id={s.id}>
              {i + 1}. {s.heading}
            </h2>
            {s.paragraphs.map((p) => (
              <p key={p}>{withLinks(p)}</p>
            ))}
            {s.bullets ? (
              <ul>
                {s.bullets.map((b) => (
                  <li key={b}>{withLinks(b)}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}

        <section aria-labelledby="procureai">
          <h2 id="procureai">How ProcureAI helps</h2>
          <ul>
            {guide.helps.map((h) => (
              <li key={h}>{withLinks(h.replaceAll("{graceHours}", String(graceHours)))}</li>
            ))}
          </ul>
          <p>
            <Link className="btn" href="/buy">
              Start a purchase
            </Link>
          </p>
          <p className="note">
            How payment and refunds work is on the <Link href="/help">help page</Link>. If you sell, <Link href="/vendors/join">register as a vendor</Link>.
          </p>
        </section>

        <section aria-labelledby="more">
          <h2 id="more">More guides</h2>
          <ul>
            {more.map((g) => (
              <li key={g.slug}>
                <Link href={`/guides/${g.slug}`}>{g.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      </article>
    </SiteShell>
  );
}
