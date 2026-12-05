import { ImageResponse } from "next/og";
import { GATE_LABEL, verdictSentence } from "@/lib/derive";
import { formatDays } from "@/lib/format";
import { getGuide } from "@/lib/guides";

export const alt = "OAuth app setup and approval wait";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const dynamic = "force-dynamic";

const INK = "#16181D";
const MUTED = "#5B6472";
const WAIT = "#F5A300";
const WAIT_LINE = "#B26A00";
const WAIT_WASH = "#FFF4D6";
const HATCH = `repeating-linear-gradient(135deg, ${WAIT_LINE} 0px, ${WAIT_LINE} 2px, ${WAIT_WASH} 2px, ${WAIT_WASH} 10px)`;

function Mark() {
  return (
    <div style={{ display: "flex", alignItems: "center" }}>
      <div style={{ display: "flex", width: 6, height: 30, background: INK, borderRadius: 2, marginRight: 6 }} />
      <div style={{ display: "flex", width: 22, height: 16, background: WAIT, border: `2px solid ${WAIT_LINE}` }} />
      <div style={{ display: "flex", width: 14, height: 16, border: `2px dashed ${WAIT_LINE}`, borderLeft: "none" }} />
    </div>
  );
}

/** The share card: app name, verdict, and the wait drawn as the product draws it. */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = getGuide(slug)?.guide;
  const days = guide?.production.days ?? null;
  const span = days ? Math.max(14, Math.ceil(days.max / 14) * 14) : 14;
  const track = 1056;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#F5F6F8", color: INK, padding: "56px 72px", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 28, fontWeight: 600 }}>
          <Mark />
          <div style={{ display: "flex", marginLeft: 16 }}>OAuth Runway</div>
        </div>
        {guide ? (
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", fontSize: guide.name.length > 18 ? 76 : 96, fontWeight: 700, letterSpacing: -2, marginTop: 40, lineHeight: 1 }}>{guide.name}</div>
            <div style={{ display: "flex", fontSize: 34, lineHeight: 1.3, marginTop: 24, maxWidth: 1000 }}>{verdictSentence(guide)}</div>
            <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, color: MUTED, marginBottom: 14 }}>
                <div style={{ display: "flex" }}>{GATE_LABEL[guide.difficulty]}</div>
                <div style={{ display: "flex", color: INK, fontWeight: 600 }}>{days && days.max > 1 ? formatDays(days) : days ? "Same day" : "No published timeline"}</div>
              </div>
              <div style={{ display: "flex", position: "relative", height: 36, alignItems: "center" }}>
                <div style={{ display: "flex", position: "absolute", left: 0, width: 6, height: 36, background: INK, borderRadius: 2 }} />
                {days && days.max > 1 ? (
                  <div style={{ display: "flex", marginLeft: 3, height: 24, width: (track * days.max) / span, border: `2px solid ${WAIT_LINE}`, borderRadius: "0 6px 6px 0", overflow: "hidden" }}>
                    <div style={{ display: "flex", width: `${(days.min / days.max) * 100}%`, background: WAIT }} />
                    <div style={{ display: "flex", flex: 1, backgroundImage: HATCH }} />
                  </div>
                ) : days ? (
                  <div style={{ display: "flex", marginLeft: 24, width: 14, height: 14, borderRadius: 7, background: INK }} />
                ) : (
                  <div style={{ display: "flex", marginLeft: 3, height: 24, width: track, border: `2px dashed ${WAIT_LINE}`, borderRight: "none" }} />
                )}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 72, fontWeight: 700, marginTop: 48 }}>Guide not found</div>
        )}
      </div>
    ),
    size,
  );
}
