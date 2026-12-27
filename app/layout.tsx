import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Inter, JetBrains_Mono } from "next/font/google";
import { cookies, headers } from "next/headers";
import { Analytics } from "@/components/analytics";
import { ConsentBanner } from "@/components/consent-banner";
import { GoogleAnalytics } from "@/components/google-analytics";
import { PwaRegister } from "@/components/pwa-register";
import { SignUpEvent } from "@/components/sign-up-event";
import { analyticsConfigured, CONSENT_COOKIE, posthogKey } from "@/lib/analytics/consent";
import { verifySession } from "@/lib/crypto";
import { accountCookieName } from "@/lib/http/session";
import "./globals.css";

const bricolage = Bricolage_Grotesque({ subsets: ["latin"], weight: ["400", "600", "700", "800"], variable: "--font-bricolage", display: "swap" });
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-inter", display: "swap" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-jetbrains", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://procureai.com.ng"),
  title: { default: "ProcureAI · Buy from vendors you don't know, safely", template: "%s" },
  openGraph: { type: "website", siteName: "ProcureAI", url: "https://procureai.com.ng", locale: "en_NG" },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "ProcureAI" },
  formatDetection: { telephone: false },
  // Google Search Console ownership check (public by design). A meta tag is not a script, so the CSP doesn't affect it.
  verification: { google: "2D6vGRG-zcpkR7OoLnAIU-AZZK320KpZXh9HWZAeeK4" },
  description: "Buy from vendors you don't know yet without the gamble. ProcureAI checks every vendor and pays them in two stages: a first part to start, the rest on delivery.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F6F3EC" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const jar = await cookies();
  const consented = jar.get(CONSENT_COOKIE)?.value === "granted";
  // The signed-in account's internal id (the signed session cookie's subject: no database read, no email or name).
  const userId = consented && posthogKey() ? (verifySession("account-session", jar.get(accountCookieName())?.value)?.split(":")[0] ?? null) : null;
  return (
    <html lang="en-NG" className={`${bricolage.variable} ${inter.variable} ${jetbrains.variable}`}>
      <body>
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        {children}
        {process.env.KORA_OFFLINE_DOUBLE === "1" ? (
          <div role="note" className="offline-banner">
            OFFLINE · KORA TEST DOUBLE — not connected to Kora. Add your sk_test_ key and run npm run dev.
          </div>
        ) : null}
        <GoogleAnalytics nonce={nonce} consented={consented} />
        <Analytics enabled={posthogKey() !== ""} userId={userId} />
        <ConsentBanner enabled={analyticsConfigured()} />
        <PwaRegister />
        <SignUpEvent />
      </body>
    </html>
  );
}
