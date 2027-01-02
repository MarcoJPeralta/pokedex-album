import type { PricedVariant } from "../api";

type Props = { name: string; variant?: PricedVariant };

/** Straight to the card's page on Cardmarket, or TCGplayer if it's only there, or else a search. */
export default function BuyLink({ name, variant }: Props) {
  const [shop, href] =
    variant?.tcg && !variant.cm
      ? ["TCGplayer", `https://www.tcgplayer.com/product/${variant.tcg}`]
      : [
          "Cardmarket",
          variant?.cm
            ? `https://www.cardmarket.com/en/Pokemon/Products?idProduct=${variant.cm}`
            : `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${encodeURIComponent(name)}`,
        ];
  return (
    <a className="buy" href={href} target="_blank" rel="noopener noreferrer" aria-label={`Buy ${name} on ${shop}`} title={shop}>
      Buy
    </a>
  );
}
