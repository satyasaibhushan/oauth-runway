import { ImageResponse } from "next/og";

export const alt = "OAuth Runway: a launch plan for OAuth approvals";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#16181d";
const MUTED = "#5b6472";
const WAIT = "#f5a300";
const WAIT_LINE = "#b26a00";
const WAIT_WASH = "#fff4d6";

/** One row of the wait bar: a label, then the bar in one of its three forms. */
function Row({ label, form }: { label: string; form: "dot" | "solid" | "open" }) {
  return (
    <div style={{ display: "flex", alignItems: "center", height: 40, marginTop: 8 }}>
      <div style={{ display: "flex", width: 300, fontSize: 26, color: MUTED }}>{label}</div>
      <div style={{ display: "flex", alignItems: "center", flex: 1, height: 40 }}>
        <div style={{ display: "flex", width: 4, height: 40, background: INK }} />
        {form === "dot" && <div style={{ display: "flex", width: 20, height: 20, borderRadius: 10, background: INK, marginLeft: 6 }} />}
        {form === "solid" && (
          <div style={{ display: "flex", height: 28, marginLeft: 2, border: `2px solid ${WAIT_LINE}`, borderRadius: "0 4px 4px 0", overflow: "hidden" }}>
            <div style={{ display: "flex", width: 190, background: WAIT }} />
            <div
              style={{
                display: "flex",
                width: 250,
                backgroundColor: WAIT_WASH,
                backgroundImage: `repeating-linear-gradient(135deg, ${WAIT_LINE} 0px, ${WAIT_LINE} 2px, ${WAIT_WASH} 2px, ${WAIT_WASH} 10px)`,
              }}
            />
          </div>
        )}
        {form === "open" && <div style={{ display: "flex", flex: 1, height: 36, marginLeft: 2, border: `2px dashed ${WAIT_LINE}`, borderRadius: "0 4px 4px 0" }} />}
      </div>
    </div>
  );
}

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#f5f6f8", color: INK, padding: "52px 72px", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 30, fontWeight: 700 }}>
          <div style={{ display: "flex", width: 6, height: 34, background: INK, marginRight: 14 }} />
          <div style={{ display: "flex", width: 34, height: 18, background: WAIT, border: `2px solid ${WAIT_LINE}`, marginRight: 18 }} />
          OAuth Runway
        </div>
        <div style={{ display: "flex", fontSize: 68, fontWeight: 800, lineHeight: 1.04, marginTop: 34, letterSpacing: -2, maxWidth: 1000 }}>
          Which OAuth approval do you start first?
        </div>
        <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 22, lineHeight: 1.3, maxWidth: 940 }}>
          A launch plan for the apps your users connect: how long each provider keeps you waiting, what to do next, and what blocks you.
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
          <Row label="Same day" form="dot" />
          <Row label="Up to 6 weeks" form="solid" />
          <Row label="No published timeline" form="open" />
        </div>
      </div>
    ),
    size,
  );
}
