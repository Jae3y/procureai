import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/json-ld";
import { SiteShell } from "@/components/site-shell";
import { env } from "@/lib/env";
import { pageAccount } from "@/lib/http/page-auth";
import { articleJsonLd, breadcrumbJsonLd, pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

const PATH = "/guides/check-a-vendor-before-you-pay";
const TITLE = "How to check a vendor in Nigeria before you pay";
const DESCRIPTION = "Six checks to run before you send money to a vendor you don't know: CAC number, account name, payment terms, delivery proof and a paper trail.";
/** Change DATE_MODIFIED only when the guide's substance changes. */
const DATE_PUBLISHED = "2026-12-02";
const DATE_MODIFIED = "2026-12-02";

export const metadata: Metadata = pageMetadata({
  path: PATH,
  title: "How to check a vendor in Nigeria before you pay · ProcureAI",
  description: DESCRIPTION,
});

/**
 * A practical guide for buyers paying a vendor they haven't used before. Every check can be done by hand; the last
 * section says which ones ProcureAI does for you. Only facts the product does today, and public-record basics.
 */
export default async function CheckAVendorGuide() {
  const signedIn = Boolean(await pageAccount());
  const graceHours = env().DELIVERY_GRACE_HOURS;
  return (
    <SiteShell signedIn={signedIn}>
      <JsonLd
        data={[
          articleJsonLd({ path: PATH, headline: TITLE, description: DESCRIPTION, datePublished: DATE_PUBLISHED, dateModified: DATE_MODIFIED }),
          breadcrumbJsonLd([
            { name: "Help", path: "/help" },
            { name: TITLE, path: PATH },
          ]),
        ]}
      />
      <article className="account-narrow legal">
        <nav aria-label="Breadcrumb" className="note" style={{ marginTop: 0 }}>
          <Link href="/help">Help</Link> · Guide
        </nav>
        <h1 className="account-title">{TITLE}</h1>
        <p className="note">
          Published <time dateTime={DATE_PUBLISHED}>2 December 2026</time> by ProcureAI.
        </p>
        <p>
          Paying a vendor you found on WhatsApp, Instagram or through a friend is often the only way to get what you need. Most vendors are honest, but once a
          transfer has gone, getting it back is hard. These six checks take a few minutes and catch most of the problems before any money moves.
        </p>

        <section aria-labelledby="cac">
          <h2 id="cac">1. Ask for their CAC number and look it up</h2>
          <p>
            A registered business has a number from the Corporate Affairs Commission. A company has an RC number; a business name (a sole trader or
            partnership) has a BN number. Ask for it, then search it on the <a href="https://www.cac.gov.ng/" rel="noopener">CAC website</a>.
          </p>
          <p>Check three things: the number exists, the name on the record is the name the vendor gave you, and the record is not marked inactive or struck off.</p>
          <p>
            Many good small sellers are not registered yet. No CAC number is not proof of fraud, but it means the other checks below matter more.
          </p>
        </section>

        <section aria-labelledby="account-name">
          <h2 id="account-name">2. Match the account name to the business</h2>
          <p>
            When you enter an account number in your bank app, it shows the name on the account before you send anything. Stop at that screen and compare.
            The name should be the business, or a person you can connect to it, such as the owner named on the CAC record.
          </p>
          <p>
            Be careful when the name belongs to someone with no link to the business, or when the vendor asks you to pay a &ldquo;cousin&rdquo; or a
            &ldquo;manager&rdquo; this one time.
          </p>
        </section>

        <section aria-labelledby="terms">
          <h2 id="terms">3. Agree the details in writing first</h2>
          <p>
            Before you pay, get the item, quantity, total price, delivery date and delivery cost in one written message. Vague quotes are where most
            arguments start. If the vendor changes the price after you have agreed, treat it as a warning.
          </p>
        </section>

        <section aria-labelledby="stages">
          <h2 id="stages">4. Don&apos;t pay everything up front</h2>
          <p>
            Paying in stages limits what you can lose. A common arrangement is part of the money to start the job and the rest on delivery. For a vendor you
            have never used, keep the first part small. A vendor who refuses any arrangement except full payment in advance is asking you to carry all of
            the risk.
          </p>
        </section>

        <section aria-labelledby="delivery">
          <h2 id="delivery">5. Decide how delivery will be confirmed</h2>
          <p>
            Agree in advance what counts as delivered: you receive the goods and check them, or the vendor sends a photo or a signed waybill. Only release the
            final payment once that has happened.
          </p>
        </section>

        <section aria-labelledby="records">
          <h2 id="records">6. Keep a paper trail</h2>
          <p>
            Save the quote, the transfer receipts and the chat. If something goes wrong, a clear record of what was agreed and what was paid is what lets
            your bank, the vendor or anyone else help you.
          </p>
        </section>

        <section aria-labelledby="procureai">
          <h2 id="procureai">How ProcureAI does these checks for you</h2>
          <p>If you buy through ProcureAI, these steps are built in:</p>
          <ul>
            <li>
              Every vendor is checked before you can pay them: their business against CAC records, and their payout account against the business or one of
              its directors. A seller without a CAC number is checked by their bank account instead, and the name on it must match the name they gave.
            </li>
            <li>Vendors&apos; replies arrive in one place, and the details are put side by side so you can compare like with like.</li>
            <li>
              You pay into a bank account opened for that purchase only. The vendor receives a first part to start (30%, or 10% for a seller new to
              ProcureAI) and the rest when delivery is confirmed.
            </li>
            <li>
              Delivery is confirmed with a 6-digit code you give the vendor when you have the goods, or by the vendor&apos;s proof of delivery followed by{" "}
              {graceHours} hours for you to report a problem.
            </li>
            <li>If something goes wrong, payouts freeze and a person at ProcureAI looks at the evidence from both sides.</li>
            <li>Every purchase ends with a record of the vendor, the checks and each payment.</li>
          </ul>
          <p>
            <Link className="btn" href="/buy">
              Start a purchase
            </Link>
          </p>
          <p className="note">
            Browse what sellers offer in the <Link href="/market">marketplace</Link>, read how payment and refunds work on the <Link href="/help">help page</Link>,
            or, if you sell, <Link href="/vendors/join">register as a vendor</Link>.
          </p>
        </section>
      </article>
    </SiteShell>
  );
}
