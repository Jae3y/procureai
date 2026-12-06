import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SiteShell } from "@/components/site-shell";
import { WelcomeFlow } from "@/components/welcome-flow";
import { pageAccount } from "@/lib/http/page-auth";
import { safeNext } from "@/lib/http/next-path";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Welcome · ProcureAI", robots: { index: false, follow: false } };

/** Two quick taps after "Continue with Google", which can't ask what email sign-up asks. Already answered: straight on. */
export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  const account = await pageAccount();
  if (!account) redirect(`/login?next=${encodeURIComponent(`/welcome?next=${encodeURIComponent(next)}`)}`);
  if (account.intent) redirect(next);
  return (
    <SiteShell signedIn>
      <WelcomeFlow firstName={account.name.split(" ")[0] ?? ""} next={next} heardKnown={Boolean(account.heardFrom)} />
    </SiteShell>
  );
}
