import { ogCard, ogSize } from "@/components/og";

export const alt = "OAuth Runway: how long until your users can connect?";
export const size = ogSize;
export const contentType = "image/png";

export default function Image() {
  return ogCard({
    title: "How long until your users can connect?",
    subtitle: "OAuth providers rated on two clocks: minutes to a dev app, days to production.",
  });
}
