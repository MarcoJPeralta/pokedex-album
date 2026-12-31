import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type OwnedCard, type User } from "../api";
import { formatEur, worth, type Prices } from "../prices";
import { FORMS, FORMS_PAGE, REGIONS, SLOTS, SPECIES, matchSpecies, pad, type Species } from "../species";
import Slot from "./Slot";
import CardSheet from "./CardSheet";

type Filter = "all" | "have" | "need";

export default function Album({ user, onLogout, onSetPassword }: { user: User; onLogout: () => void; onSetPassword: () => void }) {
  const [owned, setOwned] = useState<Map<number, OwnedCard[]>>(new Map());
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gen, setGen] = useState(1);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Species | null>(null);
  const [justStuck, setJustStuck] = useState<number | null>(null);
  const [prices, setPrices] = useState<Prices>(new Map());
  const [priceError, setPriceError] = useState(false);
  const pricesRef = useRef<Prices>(prices);
  const searchRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      const { cards } = await api.collection();
      const m = new Map<number, OwnedCard[]>();
      for (const c of cards) m.set(c.dexId, [...(m.get(c.dexId) ?? []), c]);
      setOwned(m);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The server looks up a few cards per request and hands back the rest, so keep asking.
  const loadPrices = useCallback(async (ids: string[], live: () => boolean = () => true) => {
    let todo = ids.filter((id) => !pricesRef.current.has(id));
    try {
      while (todo.length && live()) {
        const r = await api.prices(todo.slice(0, 500));
        pricesRef.current = new Map([...pricesRef.current, ...Object.entries(r.prices)]);
        setPrices(pricesRef.current);
        todo = [...r.pending, ...todo.slice(500)];
      }
      setPriceError(false);
    } catch {
      setPriceError(true);
    }
  }, []);

  const allOwned = useMemo(() => [...owned.values()].flat(), [owned]);
  const collection = useMemo(() => worth(allOwned, prices), [allOwned, prices]);

  useEffect(() => {
    let live = true;
    void loadPrices([...new Set(allOwned.map((c) => c.cardId))], () => live);
    return () => {
      live = false;
    };
  }, [allOwned, loadPrices]);

  // "/" focuses search on desktop.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const searching = query.trim().length > 0;
  const has = (s: Species) => owned.has(s.id);
  const page = useMemo(() => (gen === FORMS_PAGE ? FORMS : SPECIES.filter((s) => s.gen === gen)), [gen]);

  const visible = useMemo(() => {
    const base = searching ? SLOTS.filter(matchSpecies(query)) : page;
    if (filter === "have") return base.filter((s) => owned.has(s.id));
    if (filter === "need") return base.filter((s) => !owned.has(s.id));
    return base;
  }, [searching, query, page, filter, owned]);

  const total = SPECIES.length;
  // The Pokédex count is about the originals; regional forms are counted on their own page.
  const collected = SPECIES.filter(has).length;
  const region = REGIONS.find((r) => r.gen === gen)!;
  const regionHave = page.filter(has).length;

  const searchMatches = searching ? SLOTS.filter(matchSpecies(query)) : [];
  const exact = searchMatches.length === 1 ? searchMatches[0] : null;

  return (
    <div className="album">
      <header className="binding">
        <div className="binding-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">Pokédex Album</span>
          </div>
          <div className="tally" aria-label={`${collected} of ${total} Pokémon collected`}>
            <span className="tally-num">{collected}</span>
            <span className="tally-of">/ {total}</span>
            <span className="tally-bar" aria-hidden="true">
              <span style={{ width: `${(collected / total) * 100}%` }} />
            </span>
          </div>
          <details className="account">
            <summary aria-label="Account">{(user.name ?? user.email).slice(0, 1).toUpperCase()}</summary>
            <div className="account-menu">
              <p>{user.name ?? user.email}</p>
              {user.name && <p className="muted">{user.email}</p>}
              {user.hasPassword === false && (
                <button className="btn btn-ghost" onClick={onSetPassword}>
                  Set a password
                </button>
              )}
              <button className="btn btn-ghost" onClick={onLogout}>
                Log out
              </button>
            </div>
          </details>
        </div>
      </header>

      <div className="toolbar">
        <div className="toolbar-inner">
          <label className="search">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2.2" />
              <path d="m20 20-4-4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            <span className="sr-only">Search by name or number</span>
            <input
              ref={searchRef}
              type="search"
              inputMode="search"
              placeholder="Search name or number"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoComplete="off"
              enterKeyHint="search"
            />
          </label>
          <div className="filter" role="radiogroup" aria-label="Show">
            {(["all", "have", "need"] as Filter[]).map((f) => (
              <button
                key={f}
                role="radio"
                aria-checked={filter === f}
                className={filter === f ? "on" : ""}
                onClick={() => setFilter(f)}
              >
                {f === "all" ? "All" : f === "have" ? "Have" : "Missing"}
              </button>
            ))}
          </div>
        </div>
        {!searching && (
          <nav className="regions" aria-label="Album pages">
            {REGIONS.map((r) => (
              <button
                key={r.gen}
                className={r.gen === gen ? "on" : ""}
                aria-current={r.gen === gen ? "page" : undefined}
                onClick={() => {
                  setGen(r.gen);
                  scrollTo({ top: 0 });
                }}
              >
                {r.name}
              </button>
            ))}
          </nav>
        )}
      </div>

      <main className="page">
        {collection.copies > 0 && (
          <section className="worth" aria-label="Collection value">
            <span className="worth-label">Collection value</span>
            <strong className="worth-num">{formatEur(collection.value)}</strong>
            <span className="worth-note">
              {collection.copies} {collection.copies === 1 ? "card" : "cards"}
              {collection.unpriced > 0 && `, ${collection.unpriced} without a price`}
              {collection.loading && !priceError && ", still adding up…"}
            </span>
            {priceError && (
              <span className="worth-note" role="alert">
                Some prices didn't load.{" "}
                <button className="link" onClick={() => void loadPrices(allOwned.map((c) => c.cardId))}>
                  Try again
                </button>
              </span>
            )}
          </section>
        )}

        {searching ? (
          <div className="page-head" aria-live="polite">
            {exact ? (
              <h2>
                #{pad(exact.dex)} {exact.name}{" "}
                <span className={has(exact) ? "verdict have" : "verdict need"}>
                  {has(exact) ? "In your album" : "Not yet"}
                </span>
              </h2>
            ) : (
              <h2>
                {searchMatches.length === 0
                  ? `No Pokémon matches “${query.trim()}”`
                  : `${searchMatches.length} matches, ${searchMatches.filter(has).length} in your album`}
              </h2>
            )}
          </div>
        ) : (
          <div className="page-head">
            <h2>{region.name}</h2>
            <p>
              {gen === FORMS_PAGE
                ? "Alolan, Galarian, Hisuian and Paldean"
                : `#${pad(page[0].dex)} to #${pad(page.at(-1)!.dex)}`}
              <span className="page-count">
                {regionHave} of {page.length} stuck
              </span>
            </p>
          </div>
        )}

        {loadError && (
          <p className="form-error" role="alert">
            Your album didn't load: {loadError}{" "}
            <button className="link" onClick={() => void refresh()}>
              Try again
            </button>
          </p>
        )}

        {loaded && visible.length === 0 && !searching && (
          <p className="empty">
            {filter === "have"
              ? `Nothing stuck from ${region.name} yet. Tap any slot to add a card.`
              : `Every ${region.name} slot is filled.`}
          </p>
        )}

        <ol className="grid">
          {visible.map((s) => (
            <Slot
              key={s.id}
              species={s}
              cards={owned.get(s.id)}
              fresh={justStuck === s.id}
              onOpen={setOpen}
            />
          ))}
        </ol>
      </main>

      {open && (
        <CardSheet
          species={open}
          owned={owned.get(open.id) ?? []}
          prices={prices}
          loadPrices={loadPrices}
          onClose={() => setOpen(null)}
          onChange={async (stuckNew) => {
            await refresh();
            if (stuckNew) setJustStuck(open.id);
          }}
        />
      )}
    </div>
  );
}
