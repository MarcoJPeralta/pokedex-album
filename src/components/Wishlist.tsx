import { cardImg, type Wish } from "../api";
import { formatEur, type Prices } from "../prices";
import BuyLink from "./BuyLink";
import WishButton from "./WishButton";

type Props = { wishes: Wish[]; prices: Prices; onOpen: (wish: Wish) => void; onRemove: (wish: Wish) => void };

export default function Wishlist({ wishes, prices, onOpen, onRemove }: Props) {
  return (
    <ul className="card-grid">
      {wishes.map((w) => {
        const variants = prices.get(w.cardId);
        const eur = variants?.[0]?.eur;
        return (
          <li key={w.cardId} className="tcg wanted">
            <button className="tcg-btn" onClick={() => onOpen(w)} aria-label={`Open ${w.name}, ${w.setName ?? "unknown set"} ${w.number}`}>
              <img src={cardImg(w.image)} alt="" loading="lazy" decoding="async" />
            </button>
            <div className="tcg-meta">
              <span className="tcg-set">{w.setName ?? "Unknown set"}</span>
              <span className="tcg-no">{w.number}</span>
            </div>
            <div className="want">
              <span className="tcg-price">{eur != null ? formatEur(eur) : variants === undefined ? "…" : "No price"}</span>
              <WishButton name={w.name} wanted onToggle={() => onRemove(w)} />
              <BuyLink name={w.name} variant={variants?.[0]} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
