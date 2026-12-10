import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const base = (props: IconProps) => ({
  viewBox: "0 0 16 16",
  width: 16,
  height: 16,
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...props,
});

export const CheckIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <path d="M3 8.5l3.2 3.2L13 4.8" />
  </svg>
);

export const SearchIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <circle cx="7" cy="7" r="4.5" />
    <path d="M10.5 10.5L14 14" />
  </svg>
);

export const ExternalIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <path d="M9 3h4v4M13 3L7.5 8.5M11 9.5V13H3V5h3.5" />
  </svg>
);

export const CopyIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
    <path d="M10.5 5.5v-2a1 1 0 00-1-1h-6a1 1 0 00-1 1v6a1 1 0 001 1h2" />
  </svg>
);

export const DownloadIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <path d="M8 2.5v7.5M4.8 7.2L8 10.4l3.2-3.2M3 13h10" />
  </svg>
);

export const LinkIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <path d="M6.8 9.2a3 3 0 004.2 0l2-2a3 3 0 00-4.2-4.2l-.8.8M9.2 6.8a3 3 0 00-4.2 0l-2 2a3 3 0 004.2 4.2l.8-.8" />
  </svg>
);

export const BracesIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <path d="M5.5 2.5c-1.5 0-2 .7-2 2v1.7c0 .9-.5 1.5-1.5 1.8 1 .3 1.5.9 1.5 1.8v1.7c0 1.3.5 2 2 2M10.5 2.5c1.5 0 2 .7 2 2v1.7c0 .9.5 1.5 1.5 1.8-1 .3-1.5.9-1.5 1.8v1.7c0 1.3-.5 2-2 2" />
  </svg>
);

export const SunIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <circle cx="8" cy="8" r="3" />
    <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" />
  </svg>
);

export const MoonIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <path d="M13.5 9.8A5.8 5.8 0 016.2 2.5a5.8 5.8 0 107.3 7.3z" />
  </svg>
);

export const StopIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <rect x="3.5" y="3.5" width="9" height="9" rx="1.5" fill="currentColor" stroke="none" />
  </svg>
);

export const CrossIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <path d="M4 4l8 8M12 4l-8 8" />
  </svg>
);

export const SpinnerIcon = (props: IconProps) => (
  <svg {...base(props)}>
    <path className="spin" d="M8 2a6 6 0 106 6" />
  </svg>
);

/** Evidence glyphs differ in shape as well as colour, so they read without colour. */
export const EvidenceGlyph = ({ status, ...props }: IconProps & { status: "tested" | "sourced" | "inferred" | "uncertain" }) => {
  const shared = { viewBox: "0 0 12 12", className: "ev-glyph", "aria-hidden": true, ...props };
  if (status === "tested")
    return (
      <svg {...shared}>
        <circle cx="6" cy="6" r="6" fill="currentColor" />
        <path d="M3.3 6.2l1.9 1.9 3.5-3.9" fill="none" stroke="var(--panel)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  if (status === "sourced")
    return (
      <svg {...shared}>
        <circle cx="6" cy="6" r="6" fill="currentColor" />
        <path d="M3.5 4.2h5M3.5 6h5M3.5 7.8h3" fill="none" stroke="var(--panel)" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  if (status === "inferred")
    return (
      <svg {...shared}>
        <circle cx="6" cy="6" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 1.8" />
      </svg>
    );
  return (
    <svg {...shared}>
      <path d="M6 .8l5.6 10H.4z" fill="currentColor" />
      <path d="M6 4.6v2.8" stroke="var(--panel)" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="6" cy="9" r=".8" fill="var(--panel)" />
    </svg>
  );
};

export const Logo = ({ size = 26 }: { size?: number }) => (
  <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden>
    <rect width="32" height="32" rx="7" fill="var(--tarmac-raised)" stroke="var(--tarmac-line)" />
    <rect x="14.5" y="5" width="3" height="6" rx="1" fill="var(--signal)" />
    <rect x="6" y="16" width="3.2" height="11" rx="1" fill="var(--on-tarmac)" />
    <rect x="11.6" y="16" width="3.2" height="11" rx="1" fill="var(--on-tarmac)" />
    <rect x="17.2" y="16" width="3.2" height="11" rx="1" fill="var(--on-tarmac)" />
    <rect x="22.8" y="16" width="3.2" height="11" rx="1" fill="var(--on-tarmac)" />
  </svg>
);
