import { ImageResponse } from "next/og";

export const runtime = "nodejs";

const INK = "#14140f";
const PAPER = "#f6f3ec";

/** 192x192 PNG mark for PWA installation and Web Push notification badges (6x the 32-unit app/icon.svg). */
export function GET(): Response {
  const res = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: INK }}>
        <div style={{ position: "absolute", left: 27, top: 75, width: 42, height: 42, borderRadius: 21, background: PAPER }} />
        <div style={{ position: "absolute", left: 66, top: 90, width: 60, height: 12, background: PAPER }} />
        <div style={{ position: "absolute", left: 120, top: 72, width: 48, height: 48, borderRadius: 24, border: `12px solid ${PAPER}` }} />
      </div>
    ),
    { width: 192, height: 192 },
  );
  res.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return res;
}
