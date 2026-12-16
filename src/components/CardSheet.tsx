import { useEffect, useMemo, useRef, useState } from "react";
import { api, cardImg, type OwnedCard, type TcgCard } from "../api";
import { pad, type Species } from "../species";

type Props = {
  species: Species;
  owned: OwnedCard[];
  onClose: () => void;
  onChange: (stuckNew: boolean) => Promise<void>;
};

export default function CardSheet({ species, owned, onClose, onChange }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [cards, setCards] = useState<TcgCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const ownedIds = useMemo(() => new Set(owned.map((c) => c.cardId)), [owned]);
  const featured = owned.find((c) => c.featured)?.cardId;

  useEffect(() => {
    ref.current?.showModal();
    document.documentElement.classList.add("locked");
    return () => document.documentElement.classList.remove("locked");
  }, []);

  useEffect(() => {
    let live = true;
    api
      .cards(species.dex)
      .then((c) => live && setCards(c))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [species.dex]);

  // Owned cards first, then newest sets.
  const shown = useMemo(() => {
    if (!cards) return [];
    const f = filter.trim().toLowerCase();
    const list = f
      ? cards.filter((c) => `${c.name} ${c.setName ?? ""} ${c.number}`.toLowerCase().includes(f))
      : cards;
    return [...list].sort((a, b) => Number(ownedIds.has(b.id)) - Number(ownedIds.has(a.id)));
  }, [cards, filter, ownedIds]);

  async function toggle(card: TcgCard) {
    setBusy(card.id);
    setError(null);
    const wasEmpty = owned.length === 0;
    try {
      if (ownedIds.has(card.id)) await api.removeCard(species.dex, card.id);
      else await api.addCard(species.dex, card);
      await onChange(wasEmpty && !ownedIds.has(card.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function makeSticker(card: TcgCard) {
    setBusy(card.id);
    try {
      await api.feature(species.dex, card.id);
      await onChange(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const status =
    owned.length === 0
      ? "Not in your album yet. Tap a card you own to stick it in."
      : `In your album with ${owned.length} ${owned.length === 1 ? "card" : "cards"}.`;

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
            <p className={owned.length ? "sheet-status have" : "sheet-status"}>{status}</p>
          </div>
          <button className="close" onClick={() => ref.current?.close()} aria-label="Close">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        {cards && cards.length > 8 && (
          <label className="search search-small">
            <span className="sr-only">Filter cards</span>
            <input
              type="search"
              placeholder={`Filter ${cards.length} cards by set or name`}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </label>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        {!cards && !error && <p className="muted loading">Finding every {species.name} card…</p>}
        {cards && cards.length === 0 && (
          <p className="empty">No {species.name} cards have been printed in English yet.</p>
        )}

        <ul className="card-grid">
          {shown.map((card) => {
            const mine = ownedIds.has(card.id);
            return (
              <li key={card.id} className={mine ? "tcg mine" : "tcg"}>
                <button
                  className="tcg-btn"
                  onClick={() => void toggle(card)}
                  disabled={busy === card.id}
                  aria-pressed={mine}
                  aria-label={`${card.name}, ${card.setName ?? "unknown set"} ${card.number}${mine ? ", owned" : ""}`}
                >
                  <img src={cardImg(card.image)} alt="" loading="lazy" decoding="async" />
                  {mine && (
                    <span className="tick" aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="16" height="16">
                        <path d="m5 12 5 5 9-10" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  )}
                </button>
                <div className="tcg-meta">
                  <span className="tcg-set">{card.setName ?? "Unknown set"}</span>
                  <span className="tcg-no">{card.number}</span>
                </div>
                {mine && owned.length > 1 && (
                  <button
                    className={featured === card.id ? "feature on" : "feature"}
                    onClick={() => void makeSticker(card)}
                    disabled={featured === card.id || busy === card.id}
                  >
                    {featured === card.id ? "Shown in album" : "Show in album"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
