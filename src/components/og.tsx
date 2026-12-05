import { ImageResponse } from "next/og";

export const ogSize = { width: 1200, height: 630 };

type Clock = { label: string; value: string };

/** Shared social card: tarmac background, threshold bars, a title and up to two clocks. */
export function ogCard({ title, subtitle, clocks = [], accent = "#f5c518" }: { title: string; subtitle: string; clocks?: Clock[]; accent?: string }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#1b2025", color: "#f3f5f4", padding: "64px 72px 0", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", fontSize: 30, fontWeight: 700, color: "#a7b0b7" }}>
          <div style={{ display: "flex", width: 18, height: 34, background: accent, borderRadius: 4, marginRight: 18 }} />
          OAuth Runway
        </div>
        <div style={{ display: "flex", fontSize: title.length > 26 ? 76 : 104, fontWeight: 800, lineHeight: 1.02, marginTop: 44, letterSpacing: -2 }}>{title}</div>
        <div style={{ display: "flex", fontSize: 32, color: "#a7b0b7", marginTop: 22, lineHeight: 1.3, maxWidth: 980 }}>{subtitle}</div>
        <div style={{ display: "flex", marginTop: "auto", marginBottom: 40 }}>
          {clocks.map((clock) => (
            <div key={clock.label} style={{ display: "flex", flexDirection: "column", marginRight: 72 }}>
              <div style={{ display: "flex", fontSize: 26, color: "#a7b0b7" }}>{clock.label}</div>
              <div style={{ display: "flex", fontSize: 58, fontWeight: 800, marginTop: 4 }}>{clock.value}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", height: 44 }}>
          {Array.from({ length: 30 }, (_, index) => (
            <div key={index} style={{ display: "flex", width: 18, height: 44, marginRight: 18, background: "#f3f5f4", opacity: index > 20 ? (30 - index) / 10 : 1 }} />
          ))}
        </div>
      </div>
    ),
    ogSize,
  );
}
