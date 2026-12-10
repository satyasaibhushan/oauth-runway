type Size = 20 | 24 | 28 | 32 | 40;

/**
 * An app's mark in ink on a sunken tile, or its first letter when there is
 * no mark. Resolve `path` on the server with appIconPath from ./icon-path.
 */
export function AppIcon({ name, path, size = 24 }: { name: string; path?: string | null; size?: Size }) {
  const radius = size >= 28 ? 8 : 6;
  return (
    <span
      aria-hidden="true"
      className="inline-grid flex-none place-items-center bg-sunken text-ink"
      // The tile sits on rows that change fill on hover. In light it also gets the 1px ring every wash gets there.
      style={{ width: size, height: size, borderRadius: radius, boxShadow: "inset 0 0 0 var(--wash-ring) var(--line)" }}
    >
      {path ? (
        <svg viewBox="0 0 24 24" width={Math.round(size * 0.56)} height={Math.round(size * 0.56)} fill="currentColor">
          <path d={path} />
        </svg>
      ) : (
        <span style={{ fontSize: Math.round(size * 0.48), lineHeight: 1, fontWeight: 600 }}>{name.trim().charAt(0).toUpperCase()}</span>
      )}
    </span>
  );
}
