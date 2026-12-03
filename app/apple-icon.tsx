import { ImageResponse } from "next/og";

/**
 * The ProcureAI mark (app/icon.svg) as a 180x180 PNG: the iPhone home-screen icon, and the logo search engines are
 * given in structured data (Google wants a logo of at least 112x112 pixels). Square and opaque, because iOS rounds
 * the corners itself. Drawn at 5.625x the 32-unit SVG.
 */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

const INK = "#14140f";
const PAPER = "#f6f3ec";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: INK }}>
        {/* Filled dot: centre (8,16), radius 3.5 */}
        <div style={{ position: "absolute", left: 25, top: 70, width: 40, height: 40, borderRadius: 20, background: PAPER }} />
        {/* Bar: x 11-21, y 15-17 */}
        <div style={{ position: "absolute", left: 62, top: 84, width: 56, height: 12, background: PAPER }} />
        {/* Ring: centre (24,16), radius 3, stroke 2 */}
        <div style={{ position: "absolute", left: 113, top: 68, width: 44, height: 44, borderRadius: 22, border: `11px solid ${PAPER}` }} />
      </div>
    ),
    size,
  );
}
