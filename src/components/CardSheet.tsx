import { useEffect, useMemo, useRef, useState } from "react";
import { api, cardImg, type Copies, type OwnedCard, type TcgCard } from "../api";
import { countCopies, formatEur, resolveCopies, worth, type Prices } from "../prices";
import { pad, type Species } from "../species";

type Props = {
  species: Species;
  owned: OwnedCard[];
  prices: Prices;
  loadPrices: (ids: string[], live?: () => boolean) => Promise<void>;
  onClose: () => void;
  onChange: (stuckNew: boolean) => Promise<void>;
};

export default function CardSheet({ species, owned, prices, loadPrices, onClose, onChange }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [cards, setCards] = useState<TcgCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  const ownedById = useMemo(() => new Map(owned.map((c) => [c.cardId, c])), [owned]);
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
      .then((c) => {
        if (!live) return;
        setCards(c);
        void loadPrices(c.map((card) => card.id), () => live);
      })
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, [species.dex, loadPrices]);

  // Owned cards first, then newest sets.
  const shown = useMemo(() => {
    if (!cards) return [];
    const f = filter.trim().toLowerCase();
    const list = f
      ? cards.filter((c) => `${c.name} ${c.setName ?? ""} ${c.number}`.toLowerCase().includes(f))
      : cards;
    return [...list].sort((a, b) => Number(ownedById.has(b.id)) - Number(ownedById.has(a.id)));
  }, [cards, filter, ownedById]);

  async function add(card: TcgCard) {
    setBusy(card.id);
    setError(null);
    const wasEmpty = owned.length === 0;
    try {
      await api.addCard(species.dex, card);
      await onChange(wasEmpty);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function changeCopies(card: TcgCard, copies: Copies) {
    setBusy(card.id);
    setError(null);
    try {
      if (countCopies(copies) === 0) await api.removeCard(species.dex, card.id);
      else await api.setCopies(species.dex, card.id, copies);
      await onChange(false);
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

  const mineTotal = worth(owned, prices);
  const status =
    owned.length === 0
      ? "Not in your album yet. Tap a card you own to stick it in."
      : `${mineTotal.copies} ${mineTotal.copies === 1 ? "card" : "cards"} in your album${mineTotal.value > 0 ? `, worth ${formatEur(mineTotal.value)}` : ""}.`;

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

        {cards && cards.length > 0 && (
          <p className="price-note">
            Prices are Cardmarket's 30-day average. 1st editions, and cards Cardmarket doesn't list, use TCGplayer
            converted to euros.
          </p>
        )}

        <ul className="card-grid">
          {shown.map((card) => {
            const ownedCard = ownedById.get(card.id);
            const mine = Boolean(ownedCard);
            const variants = prices.get(card.id);
            const copies = ownedCard ? resolveCopies(ownedCard.copies, variants) : {};
            const others = variants?.filter((v) => !copies[v.id]) ?? [];
            const main = variants?.[0]?.eur;
            return (
              <li key={card.id} className={mine ? "tcg mine" : "tcg"}>
                <button
                  className="tcg-btn"
                  onClick={() => {
                    if (!mine) return void add(card);
                    const id = variants?.[0]?.id ?? "";
                    void changeCopies(card, { ...copies, [id]: (copies[id] ?? 0) + 1 });
                  }}
                  disabled={busy === card.id}
                  aria-label={`${mine ? "Add another copy of" : "Add"} ${card.name}, ${card.setName ?? "unknown set"} ${card.number}`}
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
                {!mine && (
                  <span className="tcg-price">
                    {main != null ? formatEur(main) : variants === undefined ? "…" : "No price"}
                  </span>
                )}
                {mine && (
                  <ul className="copies">
                    {Object.entries(copies).map(([id, n]) => {
                      const v = variants?.find((x) => x.id === id);
                      const label = v?.label ?? "Copies";
                      return (
                        <li key={id}>
                          <span className="copies-label">{label}</span>
                          <span className="tcg-price">
                            {v?.eur != null ? formatEur(v.eur) : variants === undefined ? "…" : "No price"}
                          </span>
                          <span className="stepper">
                            <button
                              onClick={() => void changeCopies(card, { ...copies, [id]: n - 1 })}
                              disabled={busy === card.id}
                              aria-label={`Remove one: ${label}`}
                            >
                              −
                            </button>
                            <span aria-label={`${n} owned`}>{n}</span>
                            <button
                              onClick={() => void changeCopies(card, { ...copies, [id]: n + 1 })}
                              disabled={busy === card.id || n >= 999}
                              aria-label={`Add one: ${label}`}
                            >
                              +
                            </button>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {mine && others.length > 0 && (
                  <select
                    className="add-version"
                    aria-label={`Add another version of ${card.name}`}
                    value=""
                    disabled={busy === card.id}
                    onChange={(e) => void changeCopies(card, { ...copies, [e.target.value]: 1 })}
                  >
                    <option value="" disabled>
                      Add version
                    </option>
                    {others.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}, {v.eur != null ? formatEur(v.eur) : "no price"}
                      </option>
                    ))}
                  </select>
                )}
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
