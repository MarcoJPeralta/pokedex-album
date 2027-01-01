import { useEffect, useRef, type ReactNode } from "react";
import { pad, type Species } from "../species";

type Props = { species: Species; status: string; have: boolean; onClose: () => void; children: ReactNode };

export default function Sheet({ species, status, have, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    ref.current?.showModal();
    document.documentElement.classList.add("locked");
    return () => document.documentElement.classList.remove("locked");
  }, []);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby="sheet-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <div>
            <h2 id="sheet-title">
              <span className="sheet-num">#{pad(species.dex)}</span> {species.name}
            </h2>
            <p className={have ? "sheet-status have" : "sheet-status"}>{status}</p>
          </div>
          <button className="close" onClick={() => ref.current?.close()} aria-label="Close">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
