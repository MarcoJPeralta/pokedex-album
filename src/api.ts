export type User = { id: string; email: string; name: string | null; hasPassword?: boolean };

/** Number of copies per version id; "" is a copy whose version was never chosen. */
export type Copies = Record<string, number>;

/** cm and tcg are product ids on Cardmarket and TCGplayer. */
export type PricedVariant = { id: string; label: string; eur: number | null; cm?: number; tcg?: number };

export type Wish = { cardId: string; slotId: number; name: string; image: string; setName: string | null; number: string };

export type OwnedCard = {
  dexId: number;
  cardId: string;
  name: string;
  image: string;
  setName: string | null;
  featured: boolean;
  copies: Copies;
  addedAt: number;
};

export type TcgCard = {
  id: string;
  name: string;
  number: string;
  image: string;
  setName: string | null;
};

/** `pending` cards weren't looked up yet: ask again. */
export type PriceLookup = { prices: Record<string, PricedVariant[] | null>; pending: string[] };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body ? { "content-type": "application/json" } : undefined,
    credentials: "same-origin",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  return data as T;
}

const post = (body: unknown) => ({ method: "POST", body: JSON.stringify(body) });

export const api = {
  me: () => request<{ user: User | null; providers: { google: boolean } }>("/auth/me"),
  login: (email: string, password: string) => request<{ user: User }>("/auth/login", post({ email, password })),
  register: (email: string, password: string, name: string) =>
    request<{ user: User }>("/auth/register", post({ email, password, name })),
  resetPassword: (token: string, password: string) => request<{ user: User }>("/auth/reset", post({ token, password })),
  setPassword: (password: string) => request<{ user: User }>("/auth/password", post({ password })),
  logout: () => request("/auth/logout", { method: "POST" }),
  collection: () => request<{ cards: OwnedCard[] }>("/collection"),
  wishlist: () => request<{ wishes: Wish[] }>("/wishlist"),
  addWish: ({ cardId, ...wish }: Wish) =>
    request(`/wishlist/${encodeURIComponent(cardId)}`, { method: "PUT", body: JSON.stringify(wish) }),
  removeWish: (cardId: string) => request(`/wishlist/${encodeURIComponent(cardId)}`, { method: "DELETE" }),
  share: () => request<{ token: string | null }>("/share"),
  startSharing: () => request<{ token: string | null }>("/share", { method: "POST" }),
  stopSharing: () => request<{ token: string | null }>("/share", { method: "DELETE" }),
  shared: (token: string) => request<{ name: string | null; cards: OwnedCard[] }>(`/shared/${token}`),
  sharedPrices: (token: string) => request<PriceLookup>(`/shared/${token}/prices`),
  cards: (dex: number) => request<TcgCard[]>(`/cards/${dex}`),
  addCard: (dexId: number, card: TcgCard, variant: string) =>
    request("/collection", post({ dexId, cardId: card.id, name: card.name, image: card.image, setName: card.setName, variant })),
  removeCard: (dexId: number, cardId: string) =>
    request(`/collection/${dexId}/${encodeURIComponent(cardId)}`, { method: "DELETE" }),
  setCopies: (dexId: number, cardId: string, copies: Copies) =>
    request(`/collection/${dexId}/${encodeURIComponent(cardId)}/copies`, { method: "PUT", body: JSON.stringify({ copies }) }),
  prices: (ids: string[]) =>
    request<PriceLookup>("/prices", post({ ids })),
  feature: (dexId: number, cardId: string) =>
    request(`/collection/${dexId}/featured`, { method: "PUT", body: JSON.stringify({ cardId }) }),
};

/** TCGdex image URLs come without quality/extension. */
export const cardImg = (base: string, quality: "low" | "high" = "low") => `${base}/${quality}.webp`;
