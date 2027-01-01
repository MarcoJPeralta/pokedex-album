import { cardImg, type OwnedCard } from "../api";
import { formatEur, resolveCopies, worth, type Prices } from "../prices";
import type { Species } from "../species";
import Sheet from "./Sheet";

type Props = { species: Species; owned: OwnedCard[]; prices: Prices; onClose: () => void };

/** The cards someone has of one Pokémon, in an album that was shared with you. */
export default function ViewSheet({ species, owned, prices, onClose }: Props) {
  const { copies, value } = worth(owned, prices);
  const status =
    copies === 0
      ? "Not in this album yet."
      : `${copies} ${copies === 1 ? "card" : "cards"} in this album${value > 0 ? `, worth ${formatEur(value)}` : ""}.`;
  return (
    <Sheet species={species} status={status} have={copies > 0} onClose={onClose}>
      <ul className="card-grid">
        {owned.map((card) => {
          const variants = prices.get(card.cardId);
          return (
            <li key={card.cardId} className="tcg mine">
              <div className="tcg-btn">
                <img src={cardImg(card.image)} alt={card.name} loading="lazy" decoding="async" />
              </div>
              <div className="tcg-meta">
                <span className="tcg-set">{card.setName ?? "Unknown set"}</span>
              </div>
              <ul className="copies">
                {Object.entries(resolveCopies(card.copies, variants)).map(([id, n]) => {
                  const v = variants?.find((x) => x.id === id);
                  return (
                    <li key={id}>
                      <span className="copies-label">
                        {n > 1 && <b>{n}× </b>}
                        {v?.label ?? "Card"}
                      </span>
                      <span className="tcg-price">
                        {v?.eur != null ? formatEur(v.eur) : variants === undefined ? "…" : "No price"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
