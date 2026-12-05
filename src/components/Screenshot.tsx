"use client";

import { useRef, useState } from "react";

/** A sandbox screenshot thumbnail that opens full size. Falls back to a labelled placeholder if the file is missing. */
export function Screenshot({ src, caption }: { src: string; caption: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [missing, setMissing] = useState(false);

  if (missing) return <div className="shot shot-missing">Screenshot not available: {caption}</div>;

  return (
    <>
      <button type="button" className="shot" onClick={() => dialog.current?.showModal()} aria-label={`Enlarge screenshot: ${caption}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- runtime files served by /api/attempts, unknown at build time */}
        <img src={src} alt={caption} loading="lazy" onError={() => setMissing(true)} />
      </button>
      <dialog ref={dialog} className="lightbox" onClick={(event) => event.target === dialog.current && dialog.current?.close()}>
        {/* eslint-disable-next-line @next/next/no-img-element -- same runtime file as the thumbnail */}
        <img src={src} alt={caption} />
        <div className="flex items-center justify-between gap-4 border-t border-line px-4 py-3">
          <p className="small m-0">{caption}</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}
