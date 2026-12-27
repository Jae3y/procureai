import { ImageResponse } from "next/og";

export const runtime = "nodejs";

const INK = "#14140f";
const PAPER = "#f6f3ec";

/**
 * 512x512 PNG mark for PWA splash screens and Android adaptive icons.
 * `?maskable=1` scales the emblem inside the 80% W3C maskable safe zone so Android's circle/squircle masks never clip it.
 */
export function GET(req: Request): Response {
  const maskable = new URL(req.url).searchParams.get("maskable") === "1";
  const scale = maskable ? 12 : 16;
  const offset = maskable ? 64 : 0;

  const dotSize = Math.round(7 * scale);
  const dotLeft = offset + Math.round(4.5 * scale);
  const dotTop = offset + Math.round(12.5 * scale);

  const barLeft = offset + Math.round(11 * scale);
  const barTop = offset + Math.round(15 * scale);
  const barWidth = Math.round(10 * scale);
  const barHeight = Math.round(2 * scale);

  const ringOuter = Math.round(8 * scale);
  const ringBorder = Math.round(2 * scale);
  const ringLeft = offset + Math.round(20 * scale);
  const ringTop = offset + Math.round(12 * scale);

  const res = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: INK }}>
        <div
          style={{
            position: "absolute",
            left: dotLeft,
            top: dotTop,
            width: dotSize,
            height: dotSize,
            borderRadius: Math.round(dotSize / 2),
            background: PAPER,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: barLeft,
            top: barTop,
            width: barWidth,
            height: barHeight,
            background: PAPER,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: ringLeft,
            top: ringTop,
            width: ringOuter,
            height: ringOuter,
            borderRadius: Math.round(ringOuter / 2),
            border: `${ringBorder}px solid ${PAPER}`,
          }}
        />
      </div>
    ),
    { width: 512, height: 512 },
  );
  res.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  return res;
}
