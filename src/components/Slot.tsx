import { memo } from "react";
import { cardImg, type OwnedCard } from "../api";
import { countCopies } from "../prices";
import { pad, silhouette, type Species } from "../species";

type Props = { species: Species; cards?: OwnedCard[]; fresh: boolean; onOpen: (s: Species) => void };

// Each sticker sits a little crooked, the same way every time.
const tilt = (dex: number) => (((dex * 37) % 7) - 3) * 0.6;

function Slot({ species, cards, fresh, onOpen }: Props) {
  const sticker = cards?.find((c) => c.featured) ?? cards?.[0];
  const extra = (cards ?? []).reduce((n, c) => n + countCopies(c.copies), 0) - 1;
  const label = sticker
    ? `#${pad(species.dex)} ${species.name}, collected${extra > 0 ? `, ${extra + 1} cards` : ""}`
    : `#${pad(species.dex)} ${species.name}, missing`;

  return (
    <li className={`slot${sticker ? " filled" : ""}`}>
      <button className="slot-btn" onClick={() => onOpen(species)} aria-label={label}>
        <span className="slot-frame">
          <span className="slot-num">{pad(species.dex)}</span>
          <img className="slot-shadow" src={silhouette(species.dex)} alt="" loading="lazy" decoding="async" />
          {sticker && (
            <img
              className={`sticker${fresh ? " fresh" : ""}`}
              style={{ "--tilt": `${tilt(species.dex)}deg` } as React.CSSProperties}
              src={cardImg(sticker.image)}
              alt=""
              loading="lazy"
              decoding="async"
            />
          )}
          {extra > 0 && <span className="slot-extra">+{extra}</span>}
        </span>
        <span className="slot-name">{species.name}</span>
      </button>
    </li>
  );
}

export default memo(Slot);
