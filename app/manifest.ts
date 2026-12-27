import type { MetadataRoute } from "next";

/**
 * Installable PWA manifest for core ProcureAI: buyer quote requests, marketplace browsing, and staged escrow orders.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ProcureAI · Buy from vendors you don't know, safely",
    short_name: "ProcureAI",
    description: "Buy from vendors you don't know yet without the gamble. ProcureAI checks every vendor and pays them in two stages: a first part to start, the rest on delivery.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6f3ec",
    theme_color: "#14140f",
    categories: ["shopping", "finance", "business"],
    icons: [
      { src: "/icon-192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512?maskable=1", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [
      {
        name: "Start a purchase",
        short_name: "Buy safely",
        description: "Ask vendors for quotes and pay in two protected stages",
        url: "/buy",
        icons: [{ src: "/icon-192", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Marketplace",
        short_name: "Market",
        description: "Browse products from verified Nigerian sellers",
        url: "/market",
        icons: [{ src: "/icon-192", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Your account",
        short_name: "Account",
        description: "Track your active orders and notifications",
        url: "/account",
        icons: [{ src: "/icon-192", sizes: "192x192", type: "image/png" }],
      },
    ],
  };
}
