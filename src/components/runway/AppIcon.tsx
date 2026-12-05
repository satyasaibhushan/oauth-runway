type Size = 20 | 24 | 32 | 40;

/**
 * An app's mark in ink on a sunken tile, or its first letter when there is
 * no mark. Resolve `path` on the server with appIconPath from ./icon-path.
 */
export function AppIcon({ name, path, size = 24 }: { name: string; path?: string | null; size?: Size }) {
  const radius = size >= 32 ? 8 : 6;
  return (
    <span
      aria-hidden="true"
      className="inline-grid flex-none place-items-center border border-line bg-sunken text-ink"
      style={{ width: size, height: size, borderRadius: radius }}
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
