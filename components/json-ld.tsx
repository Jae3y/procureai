import { serializeJsonLd } from "@/lib/seo";

/**
 * Structured data for search engines. A JSON-LD block is data, not a script the browser runs, so the page's
 * Content-Security-Policy doesn't apply to it and it needs no nonce. serializeJsonLd escapes seller text.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Array<Record<string, unknown>> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
