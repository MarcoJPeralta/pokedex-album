import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type OwnedCard, type User, type Wish } from "../api";
import { formatEur, worth, type Prices } from "../prices";
import { FORMS, FORMS_PAGE, REGIONS, SLOTS, SPECIES, matchSpecies, pad, type Species } from "../species";
import Slot from "./Slot";
import CardSheet from "./CardSheet";
import ShareDialog from "./ShareDialog";
import ViewSheet from "./ViewSheet";
import Wishlist from "./Wishlist";

type Filter = "all" | "have" | "need" | "want";
const FILTER_LABEL: Record<Filter, string> = { all: "All", have: "Have", need: "Missing", want: "Wishlist" };
const slotById = new Map(SLOTS.map((s) => [s.id, s]));

type Props =
  | { user: User; onLogout: () => void; onSetPassword: () => void; shared?: undefined }
  /** Someone else's album, opened from a link: nothing can be changed. */
  | { shared: string; user?: undefined };

export default function Album(props: Props) {
  const { shared } = props;
  const [owner, setOwner] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [wishes, setWishes] = useState<Wish[]>([]);
  const [wishError, setWishError] = useState<string | null>(null);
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
      let cards: OwnedCard[];
      if (shared) {
        const album = await api.shared(shared);
        cards = album.cards;
        setOwner(album.name);
      } else {
        const [mine, wanted] = await Promise.all([api.collection(), api.wishlist()]);
        cards = mine.cards;
        setWishes(wanted.wishes);
      }
      const m = new Map<number, OwnedCard[]>();
      for (const c of cards) m.set(c.dexId, [...(m.get(c.dexId) ?? []), c]);
      setOwned(m);
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }, [shared]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The server looks up a few cards per request and hands back the rest, so keep asking.
  const loadPrices = useCallback(async (ids: string[], live: () => boolean = () => true) => {
    let todo = ids.filter((id) => !pricesRef.current.has(id));
    try {
      while (todo.length && live()) {
        const r = shared ? await api.sharedPrices(shared) : await api.prices(todo.slice(0, 500));
        pricesRef.current = new Map([...pricesRef.current, ...Object.entries(r.prices)]);
        setPrices(pricesRef.current);
        todo = shared ? r.pending : [...r.pending, ...todo.slice(500)];
      }
      setPriceError(false);
    } catch {
      setPriceError(true);
    }
  }, [shared]);

  const allOwned = useMemo(() => [...owned.values()].flat(), [owned]);
  const collection = useMemo(() => worth(allOwned, prices), [allOwned, prices]);

  useEffect(() => {
    let live = true;
    void loadPrices([...new Set([...allOwned, ...wishes].map((c) => c.cardId))], () => live);
    return () => {
      live = false;
    };
  }, [allOwned, wishes, loadPrices]);

  const wanted = useMemo(() => new Set(wishes.map((w) => w.cardId)), [wishes]);
  const toggleWish = async (wish: Wish) => {
    if (wanted.has(wish.cardId)) await api.removeWish(wish.cardId);
    else await api.addWish(wish);
    setWishes((list) =>
      wanted.has(wish.cardId) ? list.filter((w) => w.cardId !== wish.cardId) : [wish, ...list],
    );
  };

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

  const wishing = filter === "want";
  const shownWishes = useMemo(() => {
    if (!searching) return wishes;
    const match = matchSpecies(query);
    const text = query.trim().toLowerCase();
    return wishes.filter(
      (w) => match(slotById.get(w.slotId)!) || `${w.name} ${w.setName ?? ""}`.toLowerCase().includes(text),
    );
  }, [wishes, searching, query]);
  const wishCost = shownWishes.reduce((sum, w) => sum + (prices.get(w.cardId)?.[0]?.eur ?? 0), 0);

  const total = SPECIES.length;
  // The Pokédex count is about the originals; regional forms are counted on their own page.
  const collected = SPECIES.filter(has).length;
  const region = REGIONS.find((r) => r.gen === gen)!;
  const regionHave = page.filter(has).length;

  const searchMatches = searching ? SLOTS.filter(matchSpecies(query)) : [];
  const whose = shared ? "this" : "your";
  const exact = searchMatches.length === 1 ? searchMatches[0] : null;

  // An empty album behind the message would look like the real one.
  if (shared && loadError) {
    return (
      <main className="page">
        <p className="form-error" role="alert">
          {loadError}{" "}
          <button className="link" onClick={() => void refresh()}>
            Try again
          </button>
        </p>
        <a className="link" href="/">
          Go to Pokédex Album
        </a>
      </main>
    );
  }

  return (
    <div className="album">
      <header className="binding">
        <div className="binding-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true" />
            <span className="brand-name">{shared && owner ? `${owner}'s album` : "Pokédex Album"}</span>
          </div>
          <div className="tally" aria-label={`${collected} of ${total} Pokémon collected`}>
            <span className="tally-num">{collected}</span>
            <span className="tally-of">/ {total}</span>
            <span className="tally-bar" aria-hidden="true">
              <span style={{ width: `${(collected / total) * 100}%` }} />
            </span>
          </div>
          {props.user ? (
          <details className="account">
            <summary aria-label="Account">{(props.user.name ?? props.user.email).slice(0, 1).toUpperCase()}</summary>
            <div className="account-menu">
              <p>{props.user.name ?? props.user.email}</p>
              {props.user.name && <p className="muted">{props.user.email}</p>}
              <button className="btn btn-ghost" onClick={() => setSharing(true)}>
                Share my album
              </button>
              {props.user.hasPassword === false && (
                <button className="btn btn-ghost" onClick={props.onSetPassword}>
                  Set a password
                </button>
              )}
              <button className="btn btn-ghost" onClick={props.onLogout}>
                Log out
              </button>
            </div>
          </details>
          ) : (
            <span className="view-only">View only</span>
          )}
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
            {((shared ? ["all", "have", "need"] : ["all", "have", "need", "want"]) as Filter[]).map((f) => (
              <button
                key={f}
                role="radio"
                aria-checked={filter === f}
                className={filter === f ? "on" : ""}
                onClick={() => setFilter(f)}
              >
                {FILTER_LABEL[f]}
              </button>
            ))}
          </div>
        </div>
        {!searching && !wishing && (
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

        {wishing ? (
          <div className="page-head" aria-live="polite">
            <h2>Wishlist</h2>
            <p>
              {shownWishes.length} {shownWishes.length === 1 ? "card" : "cards"}
              {wishCost > 0 && <span className="page-count">{formatEur(wishCost)} to get them all</span>}
            </p>
          </div>
        ) : searching ? (
          <div className="page-head" aria-live="polite">
            {exact ? (
              <h2>
                #{pad(exact.dex)} {exact.name}{" "}
                <span className={has(exact) ? "verdict have" : "verdict need"}>
                  {has(exact) ? `In ${whose} album` : "Not yet"}
                </span>
              </h2>
            ) : (
              <h2>
                {searchMatches.length === 0
                  ? `No Pokémon matches “${query.trim()}”`
                  : `${searchMatches.length} matches, ${searchMatches.filter(has).length} in ${whose} album`}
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

        {wishError && (
          <p className="form-error" role="alert">
            {wishError}
          </p>
        )}
        {wishing && loaded && shownWishes.length === 0 && (
          <p className="empty">
            {wishes.length === 0
              ? "Nothing here yet. Open a Pokémon and tap the heart on a card you want."
              : `No card on your wishlist matches “${query.trim()}”.`}
          </p>
        )}
        {wishing && (
          <Wishlist
            wishes={shownWishes}
            prices={prices}
            onOpen={(w) => setOpen(slotById.get(w.slotId)!)}
            onRemove={(w) => {
              setWishError(null);
              toggleWish(w).catch((e: Error) => setWishError(e.message));
            }}
          />
        )}

        {loaded && !wishing && visible.length === 0 && !searching && (
          <p className="empty">
            {filter === "have"
              ? `Nothing stuck from ${region.name} yet.${shared ? "" : " Tap any slot to add a card."}`
              : `Every ${region.name} slot is filled.`}
          </p>
        )}

        <ol className="grid">
          {!wishing && visible.map((s) => (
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

      {sharing && <ShareDialog onClose={() => setSharing(false)} />}
      {open && shared && (
        <ViewSheet species={open} owned={owned.get(open.id) ?? []} prices={prices} onClose={() => setOpen(null)} />
      )}
      {open && !shared && (
        <CardSheet
          species={open}
          owned={owned.get(open.id) ?? []}
          prices={prices}
          wanted={wanted}
          onWish={toggleWish}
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
