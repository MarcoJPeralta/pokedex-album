import raw from "./data/species.json";
import rawForms from "./data/forms.json";

/**
 * One album slot. Regional forms share their Pokédex number with the original but have their own
 * slot, so `id` tells slots apart: the Pokédex number, or PokeAPI's id (10000+) for a form.
 */
export type Species = { id: number; dex: number; name: string; gen: number; search: string; region?: string };

/** Album page that holds the regional forms, after the nine generations. */
export const FORMS_PAGE = 10;

const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export const SPECIES: Species[] = (raw as [number, string, number][]).map(([dex, name, gen]) => ({
  id: dex,
  dex,
  name,
  gen,
  search: fold(name),
}));

const byDex = new Map(SPECIES.map((s) => [s.dex, s]));

export const FORMS: Species[] = (rawForms as [number, number, string][]).map(([id, dex, region]) => {
  const name = `${region} ${byDex.get(dex)!.name}`;
  return { id, dex, name, gen: FORMS_PAGE, search: fold(name), region };
});

/** Every slot in Pokédex order, each original followed by its regional forms. */
export const SLOTS: Species[] = SPECIES.flatMap((s) => [s, ...FORMS.filter((f) => f.dex === s.dex)]);

const straight = (s: string) => s.replace(/’/g, "'");

/** Whether a card belongs in a slot, given that it already matches the slot's Pokédex number. */
export function fitsSlot(cardName: string, slot: Species): boolean {
  const card = straight(cardName);
  if (slot.region) return card.includes(straight(slot.name));
  // What's left after removing the regional names must still show the original, like the tag team
  // "Raichu & Alolan Raichu GX", which fits both slots.
  const forms = FORMS.filter((f) => f.dex === slot.dex && card.includes(straight(f.name)));
  if (forms.length === 0) return true;
  return forms.reduce((rest, f) => rest.replace(straight(f.name), ""), card).includes(straight(slot.name));
}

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
  { gen: FORMS_PAGE, name: "Regional forms" },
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

export const silhouette = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
