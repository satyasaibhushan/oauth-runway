import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Martian_Mono } from "next/font/google";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

const sans = Instrument_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-instrument", display: "swap" });
const mono = Martian_Mono({ subsets: ["latin"], axes: ["wdth"], variable: "--font-martian", display: "swap" });

const title = "OAuth Runway: how long until your users can connect";
const description =
  "Look up an app to see its OAuth gate, the approval wait and the cost. Compare Composio managed auth with your own OAuth app, then generate the files the review asks for.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: title, template: "%s | OAuth Runway" },
  description,
  applicationName: "OAuth Runway",
  openGraph: {
    type: "website",
    siteName: "OAuth Runway",
    title,
    description,
  },
  twitter: { card: "summary_large_image", title, description },
};

// Dark is the default. The header toggle moves this to the light page color when the visitor switches.
export const viewport: Viewport = { themeColor: "#13110e", colorScheme: "dark light" };

/**
 * Runs before first paint. A stored theme goes on <html> so the page never
 * flashes the wrong one, and with nothing stored the CSS default, dark,
 * applies. It also marks the first page of a session so the home intro plays once.
 */
const bootScript = `try{var d=document.documentElement,t=localStorage.getItem("theme");if(t==="light"||t==="dark")d.dataset.theme=t;if(!sessionStorage.getItem("runway.intro")){sessionStorage.setItem("runway.intro","1");d.dataset.intro="1"}}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: bootScript }} />
      </head>
      <body className="antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-ink focus:px-3 focus:py-2 focus:text-on-ink">
          Skip to content
        </a>
        <SiteHeader />
        <main id="main">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
