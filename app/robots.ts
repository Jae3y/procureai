import type { MetadataRoute } from "next";

/**
 * Search engines may index the public pages; accounts, orders, records and the API stay out.
 *
 * Robots rules match by prefix and the longest matching rule wins, so "/vendor" (the private dashboard) would also
 * block "/vendors/join" (the public seller sign-up page); the longer "/vendors/" allow keeps that page crawlable.
 *
 * The one API path let
 * through is a live product's photo: product pages point to it (page image, og:image, Product structured data), and a
 * crawler that may not fetch it can't show the product in image search or in product results.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/vendors/", "/api/market/listings/*/photo"],
      disallow: ["/api/", "/account", "/vendor", "/admin", "/orders/", "/buy/", "/v/", "/r/", "/reset", "/verify"],
    },
    sitemap: "https://procureai.com.ng/sitemap.xml",
  };
}
