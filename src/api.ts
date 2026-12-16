export type User = { id: string; email: string; name: string | null };

export type OwnedCard = {
  dexId: number;
  cardId: string;
  name: string;
  image: string;
  setName: string | null;
  featured: boolean;
  addedAt: number;
};

export type TcgCard = {
  id: string;
  name: string;
  number: string;
  image: string;
  setName: string | null;
};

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
  logout: () => request("/auth/logout", { method: "POST" }),
  collection: () => request<{ cards: OwnedCard[] }>("/collection"),
  cards: (dex: number) => request<TcgCard[]>(`/cards/${dex}`),
  addCard: (dexId: number, card: TcgCard) =>
    request("/collection", post({ dexId, cardId: card.id, name: card.name, image: card.image, setName: card.setName })),
  removeCard: (dexId: number, cardId: string) =>
    request(`/collection/${dexId}/${encodeURIComponent(cardId)}`, { method: "DELETE" }),
  feature: (dexId: number, cardId: string) =>
    request(`/collection/${dexId}/featured`, { method: "PUT", body: JSON.stringify({ cardId }) }),
};

/** TCGdex image URLs come without quality/extension. */
export const cardImg = (base: string, quality: "low" | "high" = "low") => `${base}/${quality}.webp`;
