import { ImageResponse } from "next/og";

export const alt = "OAuth Runway: how long until your users can connect";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/* The dark tokens from globals.css. Shared images are always dark. */
const PAGE = "#13110e";
const PANEL = "#1c1a17";
const INK = "#f2f0ec";
const MUTED = "#b5b0a9";
const INSTANT = "#12c281";
const WAIT = "#f4aa2c";
const WALL = "#f56153";

const GATES = [
  { label: "Instant", color: INSTANT },
  { label: "No review", color: INSTANT },
  { label: "Reviewed", color: WAIT },
  { label: "Audited", color: WALL },
  { label: "Partner", color: WALL },
];

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: PAGE, color: INK, padding: "56px 72px", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "flex-end", fontSize: 30, fontWeight: 700 }}>
          <div style={{ display: "flex", width: 8, height: 14, borderRadius: 3, background: INSTANT, marginRight: 5 }} />
          <div style={{ display: "flex", width: 8, height: 22, borderRadius: 3, background: WAIT, marginRight: 5 }} />
          <div style={{ display: "flex", width: 8, height: 30, borderRadius: 3, background: WALL, marginRight: 16 }} />
          OAuth Runway
        </div>
        <div style={{ display: "flex", fontSize: 76, fontWeight: 800, lineHeight: 1.04, marginTop: 44, letterSpacing: -2, maxWidth: 940 }}>
          How long until your users can connect?
        </div>
        <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 24, lineHeight: 1.3, maxWidth: 920 }}>
          The OAuth gate, the approval wait and the cost for each app, and the files its review asks for.
        </div>
        <div style={{ display: "flex", marginTop: "auto" }}>
          {GATES.map((gate) => (
            <div key={gate.label} style={{ display: "flex", flexDirection: "column", flex: 1, marginRight: 12, background: PANEL, borderRadius: 12, overflow: "hidden" }}>
              <div style={{ display: "flex", height: 6, background: gate.color }} />
              <div style={{ display: "flex", padding: "18px 20px 20px", fontSize: 26, fontWeight: 700 }}>{gate.label}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
