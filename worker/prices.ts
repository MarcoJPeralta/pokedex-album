// Market prices in euros, per printed version of a card. TCGdex only returns prices one card at a
// time, so they are kept in D1 for a day and refreshed a few cards per request.

const TCGDEX_CARD = "https://api.tcgdex.net/v2/en/cards/";
const USD_TO_EUR = "https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR"; // ECB reference rate
const FRESH_MS = 864e5;
// The Workers free plan allows 50 subrequests per request; leave room for D1 and the exchange rate.
const FETCHES_PER_REQUEST = 25;

/** cm and tcg are the version's product ids on Cardmarket and TCGplayer, for links to buy it. */
export type PricedVariant = { id: string; label: string; eur: number | null; cm?: number; tcg?: number };

type Cardmarket = { idProduct?: number } & Record<string, number | string | null | undefined>;
type Tcgplayer = Record<
  string,
  { productId?: number; marketPrice?: number | null; midPrice?: number | null } | string | undefined
>;
type Pricing = { cardmarket?: Cardmarket | null; tcgplayer?: Tcgplayer | null };
type RawVariant = {
  type: string;
  subtype?: string;
  size?: string;
  foil?: string;
  stamp?: string[];
  thirdParty?: { cardmarket?: number; tcgplayer?: number };
  pricing?: Pricing;
};
export type RawCard = { variants_detailed?: RawVariant[]; pricing?: Pricing };

const TYPE_LABEL: Record<string, string> = { normal: "Normal", holo: "Holo", reverse: "Reverse holo" };
const humanize = (s: string) => s.replace(/-(?!\d)/g, " ");

/** The 24-hour average is the most current; the trend can be cents on rarely sold cards. */
function cardmarketPrice(m: Cardmarket, suffix: "" | "-holo"): number | null {
  for (const field of ["avg1", "avg7", "avg30", "trend", "avg", "low"]) {
    const v = m[field + suffix];
    if (typeof v === "number" && v > 0) return v;
  }
  return null;
}

function tcgplayerPrice(t: Tcgplayer, keys: string[]): number | null {
  for (const key of keys) {
    const p = t[key];
    if (typeof p !== "object") continue;
    const v = p.marketPrice || p.midPrice;
    if (v) return v;
  }
  return null;
}

export function priceVariants(card: RawCard, usdToEur: number | null): PricedVariant[] {
  const raw = card.variants_detailed?.length ? card.variants_detailed : [{ type: "normal" } as RawVariant];
  const seen = new Map<string, number>();

  return raw.map((v) => {
    const stamps = v.stamp ?? [];
    const extras = [...stamps, v.subtype, v.foil && `${v.foil}-foil`, v.size !== "standard" && v.size].filter(
      (x): x is string => Boolean(x),
    );
    // Our own key: TCGdex's variantId is missing or repeated on some cards.
    const key = [v.type, ...extras].join(".").replace(/[^\w.-]/g, "").slice(0, 70);
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);

    // Card-level prices describe the regular printing, never a stamped or jumbo one.
    const fallback = extras.length === 0 ? card.pricing : undefined;
    const cm = v.pricing?.cardmarket ?? fallback?.cardmarket;
    const tcg = v.pricing?.tcgplayer ?? fallback?.tcgplayer;

    // Cardmarket lists several finishes under one product; "-holo" is then the shinier one.
    const shares = (type: string) =>
      raw.some((o) => o !== v && o.type === type && (o.pricing?.cardmarket ?? cm)?.idProduct === cm?.idProduct);
    const shiny = v.type === "reverse" || (v.type === "holo" && shares("normal"));
    let eur: number | null = null;
    if (cm) {
      eur = cardmarketPrice(cm, shiny ? "-holo" : "");
      const mixed = ["normal", "holo", "reverse"].some((t) => t !== v.type && shares(t));
      if (eur === null && !mixed) eur = cardmarketPrice(cm, shiny ? "" : "-holo");
    }

    // Cardmarket mixes 1st edition with unlimited copies, TCGplayer separates them.
    const first = stamps.includes("1st-edition");
    if (tcg && usdToEur && (first || eur === null)) {
      const keys = first
        ? v.type === "holo" ? ["1st-edition-holofoil"] : ["1st-edition"]
        : v.type === "reverse" ? ["reverse-holofoil"]
        : v.type === "holo" ? ["holofoil", "unlimited-holofoil"]
        : ["normal", "unlimited", ...(raw.length === 1 ? ["holofoil"] : [])];
      const usd = tcgplayerPrice(tcg, keys);
      if (usd) eur = usd * usdToEur;
    }

    const name = TYPE_LABEL[v.type] ?? humanize(v.type);
    const label = extras.length ? `${name} (${extras.map(humanize).join(", ")})` : name;
    const listed = Object.values(tcg ?? {}).find((p) => typeof p === "object" && p?.productId);
    return {
      cm: cm?.idProduct ?? v.thirdParty?.cardmarket,
      tcg: v.thirdParty?.tcgplayer ?? (typeof listed === "object" ? listed.productId : undefined),
      id: nth > 1 ? `${key}.${nth}` : key,
      label: nth > 1 ? `${label} #${nth}` : label,
      eur: eur === null ? null : Math.round(eur * 100) / 100,
    };
  });
}

export type PriceResult = {
  /** null: the card exists in the album but its prices couldn't be fetched. */
  prices: Record<string, PricedVariant[] | null>;
  /** Not looked up yet; ask again with these. */
  pending: string[];
};

export async function getPrices(
  db: D1Database,
  ids: string[],
  cachedJson: <T>(url: string, ttl: number) => Promise<T>,
): Promise<PriceResult> {
  const { results } = await db
    .prepare("SELECT card_id, variants, fetched_at FROM card_prices WHERE card_id IN (SELECT value FROM json_each(?))")
    .bind(JSON.stringify(ids))
    .all<{ card_id: string; variants: string; fetched_at: number }>();
  const stored = new Map(results.map((r) => [r.card_id, r]));

  const now = Date.now();
  const prices: PriceResult["prices"] = {};
  const stale: string[] = [];
  for (const id of ids) {
    const row = stored.get(id);
    if (row && now - row.fetched_at < FRESH_MS) prices[id] = JSON.parse(row.variants);
    else stale.push(id);
  }

  const batch = stale.slice(0, FETCHES_PER_REQUEST);
  if (batch.length) {
    const rate = await cachedJson<{ rates: { EUR: number } }>(USD_TO_EUR, 86400)
      .then((r) => r.rates.EUR)
      .catch(() => null);
    const writes: D1PreparedStatement[] = [];
    await Promise.all(
      batch.map(async (id) => {
        try {
          const res = await fetch(TCGDEX_CARD + encodeURIComponent(id));
          if (!res.ok) throw new Error(`TCGdex ${res.status}`);
          const variants = priceVariants(await res.json<RawCard>(), rate);
          prices[id] = variants;
          // Without an exchange rate some prices are missing, so don't keep them for a day.
          if (rate) {
            writes.push(
              db
                .prepare("INSERT OR REPLACE INTO card_prices (card_id, variants, fetched_at) VALUES (?, ?, ?)")
                .bind(id, JSON.stringify(variants), now),
            );
          }
        } catch (err) {
          console.warn(JSON.stringify({ msg: "price fetch failed", id, error: String(err) }));
          const row = stored.get(id);
          prices[id] = row ? JSON.parse(row.variants) : null;
        }
      }),
    );
    if (writes.length) await db.batch(writes);
  }
  return { prices, pending: stale.slice(FETCHES_PER_REQUEST) };
}
