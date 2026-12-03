import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";
import { ForgotForm } from "@/components/auth-forms";
import { SiteShell } from "@/components/site-shell";
import { SUPPORT_EMAIL } from "@/lib/legal";

export const metadata: Metadata = pageMetadata({
  path: "/forgot",
  title: "Reset your password · ProcureAI",
  description: "Forgot your ProcureAI password? Enter your email address to set a new one.",
  noindex: true,
});

export default function ForgotPage() {
  return (
    <SiteShell signedIn={false}>
      <ForgotForm support={SUPPORT_EMAIL} />
    </SiteShell>
  );
}
