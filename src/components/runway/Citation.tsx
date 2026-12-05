/** Superscript source numbers that link to the source list. Ids not in the guide are skipped. */
export function Citation({ ids, numbers }: { ids: string[]; numbers: Map<string, number> }) {
  const refs = [...new Set(ids.map((id) => numbers.get(id)).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
  if (!refs.length) return null;
  return (
    <sup className="cite">
      <span className="sr-only">Sources </span>
      {refs.map((n, index) => (
        <span key={n}>
          {index > 0 && ","}
          <a href={`#source-${n}`} aria-label={`Source ${n}`}>
            {n}
          </a>
        </span>
      ))}
    </sup>
  );
}

/** Map source id to its 1-based number in the guide's list. */
export function sourceNumbers(sources: Array<{ id: string }>): Map<string, number> {
  return new Map(sources.map((source, index) => [source.id, index + 1]));
}
