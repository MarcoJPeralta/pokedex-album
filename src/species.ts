import raw from "./data/species.json";

export type Species = { dex: number; name: string; gen: number; search: string };

const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export const SPECIES: Species[] = (raw as [number, string, number][]).map(([dex, name, gen]) => ({
  dex,
  name,
  gen,
  search: fold(name),
}));

export const REGIONS = [
  { gen: 1, name: "Kanto" },
  { gen: 2, name: "Johto" },
  { gen: 3, name: "Hoenn" },
  { gen: 4, name: "Sinnoh" },
  { gen: 5, name: "Unova" },
  { gen: 6, name: "Kalos" },
  { gen: 7, name: "Alola" },
  { gen: 8, name: "Galar" },
  { gen: 9, name: "Paldea" },
];

export const pad = (n: number) => String(n).padStart(3, "0");

/** Name match ("char", "mr mime", "flabebe") or number match ("6", "#006"). */
export function matchSpecies(query: string): (s: Species) => boolean {
  const q = query.trim();
  if (!q) return () => true;
  const num = q.replace(/^#/, "");
  if (/^\d+$/.test(num)) {
    const n = Number(num);
    return (s) => s.dex === n;
  }
  const f = fold(q);
  return (s) => s.search.includes(f);
}

export const silhouette = (dex: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dex}.png`;
