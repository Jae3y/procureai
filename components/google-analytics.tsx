import Script from "next/script";

/**
 * Google Analytics 4 page tag. Renders nothing unless NEXT_PUBLIC_GA_MEASUREMENT_ID is set AND the visitor has accepted
 * analytics (the pai_consent cookie, see lib/analytics/consent.ts), so local builds and visitors who declined send nothing.
 * The page's CSP nonce is passed through; 'strict-dynamic' then allows the scripts gtag loads.
 */
export function GoogleAnalytics({ nonce, consented }: { nonce?: string; consented: boolean }) {
  const id = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  if (!id || !consented) return null;
  return (
    <>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${id}`} strategy="afterInteractive" nonce={nonce} />
      <Script id="ga4-init" strategy="afterInteractive" nonce={nonce}>
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${id}',{anonymize_ip:true});`}
      </Script>
    </>
  );
}
