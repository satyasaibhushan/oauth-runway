/** The mark: three bars for the three gates. Longer wait, taller bar. */
export function RunwayMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="flex-none">
      <rect x="2" y="11" width="4" height="6" rx="1.5" fill="var(--instant-solid)" />
      <rect x="8" y="7" width="4" height="10" rx="1.5" fill="var(--wait-solid)" />
      <rect x="14" y="3" width="4" height="14" rx="1.5" fill="var(--wall-solid)" />
    </svg>
  );
}
