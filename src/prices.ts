import type { Copies, OwnedCard, PricedVariant } from "./api";

/** undefined while loading, null when the lookup failed. */
export type Prices = Map<string, PricedVariant[] | null>;

const euro = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });
export const formatEur = (n: number) => euro.format(n);

export const countCopies = (copies: Copies) => Object.values(copies).reduce((a, b) => a + b, 0);

/** Copies with no chosen version (or one that no longer exists) count as the card's main version. */
export function resolveCopies(copies: Copies, variants?: PricedVariant[] | null): Copies {
  if (!variants?.length) return copies;
  const out: Copies = {};
  for (const [id, n] of Object.entries(copies)) {
    const key = variants.some((v) => v.id === id) ? id : variants[0].id;
    out[key] = (out[key] ?? 0) + n;
  }
  return out;
}

export function worth(cards: OwnedCard[], prices: Prices) {
  // A card showing two Pokémon can sit in two slots, but it is still the same card.
  const unique = new Map(cards.map((c) => [c.cardId, c]));
  const sum = { value: 0, copies: 0, unpriced: 0, loading: false };
  for (const card of unique.values()) {
    const variants = prices.get(card.cardId);
    if (variants === undefined) sum.loading = true;
    for (const [id, n] of Object.entries(resolveCopies(card.copies, variants))) {
      sum.copies += n;
      const eur = variants?.find((v) => v.id === id)?.eur;
      if (eur != null) sum.value += eur * n;
      else if (variants !== undefined) sum.unpriced += n;
    }
  }
  return sum;
}
