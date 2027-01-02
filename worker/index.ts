import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import {
  createSession,
  currentUser,
  destroySession,
  hashPassword,
  randomToken,
  sha256,
  verifyPassword,
  type SessionUser,
} from "./auth";
import { ensureSchema } from "./schema";
import { SLOTS, fitsSlot } from "../src/species";
import { getPrices } from "./prices";
import { LIMITS, clear, prune, record, retryAfter, tooMany } from "./ratelimit";

type AppEnv = { Bindings: Env; Variables: { user: SessionUser } };
type Ctx = Context<AppEnv>;

const TCGDEX = "https://api.tcgdex.net/v2/en";
// "dex" in routes and in the database is a slot id: a Pokédex number, or a regional form's own id.
const slots = new Map(SLOTS.map((s) => [s.id, s]));
const CARD_ID_RE = /^[\w.-]{1,64}$/;
const VARIANT_RE = /^[\w.-]{0,80}$/;
const MAX_COPIES = 999;
const MAX_WISHES = 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const app = new Hono<AppEnv>().basePath("/api");

app.use(async (c, next) => {
  await ensureSchema(c.env.DB);
  await next();
});

app.onError((err, c) => {
  console.error(JSON.stringify({ msg: "unhandled", path: c.req.path, error: String(err) }));
  return c.json({ error: "Something went wrong on our side. Try again in a moment." }, 500);
});

const clientIp = (c: Ctx) => c.req.header("cf-connecting-ip") ?? "local";

function limited(c: Ctx, seconds: number) {
  c.header("retry-after", String(seconds));
  return c.json({ error: tooMany(seconds) }, 429);
}

const googleEnabled = (env: Env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

/* ---------------------------------------------------------------- auth -- */

app.get("/auth/me", async (c) => {
  const user = await currentUser(c);
  return c.json({ user, providers: { google: googleEnabled(c.env) } });
});

app.post("/auth/register", async (c) => {
  const body = await c.req.json<{ email?: string; password?: string; name?: string }>().catch(() => ({}));
  const email = String((body as { email?: string }).email ?? "").trim().toLowerCase();
  const password = String((body as { password?: string }).password ?? "");
  const name = String((body as { name?: string }).name ?? "").trim().slice(0, 60) || null;
  if (!EMAIL_RE.test(email)) return c.json({ error: "Enter a valid email address." }, 400);
  if (password.length < 8) return c.json({ error: "Use a password with at least 8 characters." }, 400);

  const ipLimit = LIMITS.registerIp(clientIp(c));
  const wait = await retryAfter(c.env.DB, [ipLimit]);
  if (wait) return limited(c, wait);
  await record(c.env.DB, [ipLimit.key]);

  const existing = await c.env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (existing) return c.json({ error: "That email already has an album. Log in instead." }, 409);

  const id = crypto.randomUUID();
  await c.env.DB.prepare(
    "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(id, email, name, await hashPassword(password), Date.now())
    .run();
  await createSession(c, id);
  return c.json({ user: { id, email, name } });
});

app.post("/auth/login", async (c) => {
  const body = await c.req.json<{ email?: string; password?: string }>().catch(() => ({}));
  const email = String((body as { email?: string }).email ?? "").trim().toLowerCase();
  const password = String((body as { password?: string }).password ?? "");

  const emailLimit = LIMITS.loginEmail(email);
  const ipLimit = LIMITS.loginIp(clientIp(c));
  const wait = await retryAfter(c.env.DB, [emailLimit, ipLimit]);
  if (wait) return limited(c, wait);

  const row = await c.env.DB.prepare("SELECT id, email, name, password_hash FROM users WHERE email = ?")
    .bind(email)
    .first<SessionUser & { password_hash: string | null }>();
  if (!row?.password_hash || !(await verifyPassword(password, row.password_hash))) {
    await record(c.env.DB, [emailLimit.key, ipLimit.key]);
    c.executionCtx.waitUntil(prune(c.env.DB));
    return c.json(
      {
        error: row && !row.password_hash
          ? "This account uses Google sign-in. Continue with Google."
          : "Email or password is incorrect.",
      },
      401,
    );
  }
  await clear(c.env.DB, emailLimit.key);
  await createSession(c, row.id);
  return c.json({ user: { id: row.id, email: row.email, name: row.name } });
});

// Choosing a new password from a reset link. The link works once.
app.post("/auth/reset", async (c) => {
  const body = await c.req.json<{ token?: unknown; password?: unknown }>().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (password.length < 8) return c.json({ error: "Use a password with at least 8 characters." }, 400);

  const db = c.env.DB;
  const reset = await db
    .prepare("DELETE FROM password_resets WHERE token_hash = ? AND expires_at > ? RETURNING user_id")
    .bind(await sha256(token), Date.now())
    .first<{ user_id: string }>();
  const user = reset
    ? await db.prepare("SELECT id, email, name FROM users WHERE id = ?").bind(reset.user_id).first<SessionUser>()
    : null;
  if (!user) return c.json({ error: "This link has expired or was already used. Ask for a new one." }, 400);

  await db.batch([
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(await hashPassword(password), user.id),
    db.prepare("DELETE FROM password_resets WHERE user_id = ?").bind(user.id),
    // Whoever knew the old password is logged out.
    db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
  ]);
  await clear(db, LIMITS.loginEmail(user.email).key);
  await createSession(c, user.id);
  return c.json({ user });
});

// Adds a password to an account that has none. Those only come from Google, which verified the email.
app.post("/auth/password", async (c) => {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "Log in first." }, 401);
  const body = await c.req.json<{ password?: unknown }>().catch(() => null);
  const password = typeof body?.password === "string" ? body.password : "";
  if (password.length < 8) return c.json({ error: "Use a password with at least 8 characters." }, 400);
  const { meta } = await c.env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ? AND password_hash IS NULL")
    .bind(await hashPassword(password), user.id)
    .run();
  if (!meta.changes) return c.json({ error: "This account already has a password." }, 409);
  return c.json({ user: { ...user, hasPassword: true } });
});

app.post("/auth/logout", async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

/* -------------------------------------------------------- google oauth -- */

const redirectUri = (c: Ctx) => new URL("/api/auth/google/callback", c.req.url).toString();

app.get("/auth/google", (c) => {
  if (!googleEnabled(c.env)) return c.redirect("/?error=google_unavailable");
  const state = randomToken(16);
  setCookie(c, "oauth_state", state, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Lax",
    path: "/api/auth/google",
    maxAge: 600,
  });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID!,
    redirect_uri: redirectUri(c),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  }).toString();
  return c.redirect(url.toString());
});

app.get("/auth/google/callback", async (c) => {
  const { code, state } = c.req.query();
  const expected = getCookie(c, "oauth_state");
  deleteCookie(c, "oauth_state", { path: "/api/auth/google" });
  if (!googleEnabled(c.env)) return c.redirect("/?error=google_unavailable");
  if (!code || !state || state !== expected) {
    return c.redirect("/?error=google_failed");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID!,
      client_secret: c.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: redirectUri(c),
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) return c.redirect("/?error=google_failed");
  const { access_token } = await tokenRes.json<{ access_token: string }>();

  const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { authorization: `Bearer ${access_token}` },
  });
  if (!infoRes.ok) return c.redirect("/?error=google_failed");
  const info = await infoRes.json<{ sub: string; email: string; email_verified: boolean; name?: string }>();
  if (!info.email_verified) return c.redirect("/?error=google_unverified");

  const db = c.env.DB;
  const email = info.email.toLowerCase();
  let lostPassword = false;
  let user = await db.prepare("SELECT id FROM users WHERE google_sub = ?").bind(info.sub).first<{ id: string }>();
  if (!user) {
    // Link to an existing email/password account with the same verified email.
    const existing = await db
      .prepare("SELECT id, password_hash FROM users WHERE email = ?")
      .bind(email)
      .first<{ id: string; password_hash: string | null }>();
    if (existing) {
      user = existing;
      lostPassword = existing.password_hash !== null;
      // Sign-up doesn't verify emails, so someone else may have made this account. Google proves who
      // owns the address: drop every other way in. The owner can set a password again right after.
      await db.batch([
        db.prepare("UPDATE users SET google_sub = ?, password_hash = NULL WHERE id = ?").bind(info.sub, user.id),
        db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
        db.prepare("DELETE FROM password_resets WHERE user_id = ?").bind(user.id),
      ]);
    } else {
      user = { id: crypto.randomUUID() };
      await db
        .prepare("INSERT INTO users (id, email, name, google_sub, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(user.id, email, info.name ?? null, info.sub, Date.now())
        .run();
    }
  }
  await createSession(c, user.id);
  return c.redirect(lostPassword ? "/#set-password" : "/");
});

/* ---------------------------------------------------------- card data -- */

type TcgCard = { id: string; localId: string; name: string; image?: string };
type TcgSet = { id: string; name: string };

async function cachedJson<T>(c: Ctx, url: string, ttl: number): Promise<T> {
  const cache = caches.default;
  const key = new Request(url);
  const hit = await cache.match(key);
  if (hit) return hit.json<T>();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`TCGdex ${res.status} for ${url}`);
  const data = await res.json<T>();
  c.executionCtx.waitUntil(
    cache.put(key, new Response(JSON.stringify(data), {
      headers: { "content-type": "application/json", "cache-control": `public, max-age=${ttl}` },
    })),
  );
  return data;
}

// All cards for one album slot, newest set first.
app.get("/cards/:dex", async (c) => {
  const slot = slots.get(Number(c.req.param("dex")));
  if (!slot) return c.json({ error: "Unknown Pokédex number." }, 400);

  const [cards, sets] = await Promise.all([
    cachedJson<TcgCard[]>(c, `${TCGDEX}/cards?dexId=eq:${slot.dex}`, 86400),
    cachedJson<TcgSet[]>(c, `${TCGDEX}/sets`, 86400),
  ]);
  const setOrder = new Map(sets.map((s, i) => [s.id, i]));
  const setName = new Map(sets.map((s) => [s.id, s.name]));
  const setOf = (id: string) => id.slice(0, id.lastIndexOf("-"));

  const result = cards
    // Physical cards only: skip entries without art and the digital-only TCG Pocket sets.
    .filter((card) => card.image && !card.image.includes("/tcgp/") && fitsSlot(card.name, slot))
    .map((card) => ({
      id: card.id,
      name: card.name,
      number: card.localId,
      image: card.image!,
      setName: setName.get(setOf(card.id)) ?? null,
      order: setOrder.get(setOf(card.id)) ?? -1,
    }))
    .sort((a, b) => b.order - a.order)
    .map(({ order: _order, ...rest }) => rest);

  c.header("cache-control", "public, max-age=3600");
  return c.json(result);
});

/* --------------------------------------------------------- collection -- */

const requireUser = async (c: Ctx, next: () => Promise<void>) => {
  const user = await currentUser(c);
  if (!user) return c.json({ error: "Log in to manage your album." }, 401);
  c.set("user", user);
  await next();
};
app.use("/collection", requireUser);
app.use("/collection/*", requireUser);
app.use("/prices", requireUser);

app.post("/prices", async (c) => {
  const b = await c.req.json<{ ids: unknown }>().catch(() => null);
  if (!Array.isArray(b?.ids) || b.ids.length > 500) return c.json({ error: "Those prices could not be loaded." }, 400);
  const ids = [...new Set(b.ids.filter((id): id is string => typeof id === "string" && CARD_ID_RE.test(id)))];
  return c.json(await getPrices(c.env.DB, ids, (url, ttl) => cachedJson(c, url, ttl)));
});

async function loadCollection(db: D1Database, userId: string) {
  const cards = db.prepare(
    `SELECT dex_id AS dexId, card_id AS cardId, card_name AS name, image, set_name AS setName,
            featured, added_at AS addedAt
     FROM owned_cards WHERE user_id = ? ORDER BY dex_id, added_at`,
  ).bind(userId);
  const copies = db.prepare("SELECT card_id, variant, quantity FROM owned_copies WHERE user_id = ?").bind(userId);
  const [cardRows, copyRows] = await db.batch<Record<string, unknown>>([cards, copies]);
  const byCard = new Map<string, Record<string, number>>();
  for (const r of copyRows.results as { card_id: string; variant: string; quantity: number }[]) {
    byCard.set(r.card_id, { ...byCard.get(r.card_id), [r.variant]: r.quantity });
  }
  return cardRows.results.map((r) => ({
    ...r,
    featured: Boolean(r.featured),
    copies: byCard.get(r.cardId as string) ?? { "": 1 },
  }));
}

app.get("/collection", async (c) => c.json({ cards: await loadCollection(c.env.DB, c.var.user.id) }));

app.post("/collection", async (c) => {
  const b = await c.req
    .json<{ dexId: number; cardId: string; name: string; image: string; setName?: string | null; variant?: string }>()
    .catch(() => null);
  if (
    !b ||
    !slots.has(b.dexId) ||
    typeof b.cardId !== "string" || !CARD_ID_RE.test(b.cardId) ||
    (b.variant !== undefined && (typeof b.variant !== "string" || !VARIANT_RE.test(b.variant))) ||
    typeof b.name !== "string" ||
    typeof b.image !== "string" || !b.image.startsWith("https://assets.tcgdex.net/")
  ) {
    return c.json({ error: "That card could not be added." }, 400);
  }
  const db = c.env.DB;
  const uid = c.var.user.id;
  // Already in another Pokémon's slot: it's the same card, so its copies stay as they are.
  await db
    .prepare(
      `INSERT OR IGNORE INTO owned_copies (user_id, card_id, variant, quantity)
       SELECT ?1, ?2, ?3, 1 WHERE NOT EXISTS (SELECT 1 FROM owned_cards WHERE user_id = ?1 AND card_id = ?2)`,
    )
    .bind(uid, b.cardId, b.variant ?? "")
    .run();
  // Got it, so it's no longer a wish.
  await db.prepare("DELETE FROM wishlist WHERE user_id = ? AND card_id = ?").bind(uid, b.cardId).run();
  const hasFeatured = await db
    .prepare("SELECT 1 FROM owned_cards WHERE user_id = ? AND dex_id = ? AND featured = 1")
    .bind(uid, b.dexId)
    .first();
  await db
    .prepare(
      `INSERT OR IGNORE INTO owned_cards (user_id, dex_id, card_id, card_name, image, set_name, featured, added_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(uid, b.dexId, b.cardId, b.name.slice(0, 80), b.image, b.setName?.slice(0, 80) ?? null, hasFeatured ? 0 : 1, Date.now())
    .run();
  return c.json({ ok: true });
});

// Replaces how many copies of each version the user has of a card already in the album.
app.put("/collection/:dex/:cardId/copies", async (c) => {
  const dex = Number(c.req.param("dex"));
  const cardId = c.req.param("cardId");
  const b = await c.req.json<{ copies: Record<string, number> }>().catch(() => null);
  const copies = b?.copies && typeof b.copies === "object" ? Object.entries(b.copies).filter(([, n]) => n !== 0) : [];
  if (
    copies.length < 1 || copies.length > 40 ||
    copies.some(([v, n]) => !VARIANT_RE.test(v) || !Number.isInteger(n) || n < 1 || n > MAX_COPIES)
  ) {
    return c.json({ error: `Choose between 1 and ${MAX_COPIES} copies.` }, 400);
  }
  const db = c.env.DB;
  const uid = c.var.user.id;
  const owned = await db
    .prepare("SELECT 1 FROM owned_cards WHERE user_id = ? AND dex_id = ? AND card_id = ?")
    .bind(uid, dex, cardId)
    .first();
  if (!owned) return c.json({ error: "That card isn't in your album." }, 404);
  await db.batch([
    db.prepare("DELETE FROM owned_copies WHERE user_id = ? AND card_id = ?").bind(uid, cardId),
    ...copies.map(([variant, n]) =>
      db
        .prepare("INSERT INTO owned_copies (user_id, card_id, variant, quantity) VALUES (?, ?, ?, ?)")
        .bind(uid, cardId, variant, n),
    ),
  ]);
  return c.json({ ok: true });
});

app.delete("/collection/:dex/:cardId", async (c) => {
  const dex = Number(c.req.param("dex"));
  const cardId = c.req.param("cardId");
  const db = c.env.DB;
  const uid = c.var.user.id;
  await db.prepare("DELETE FROM owned_cards WHERE user_id = ? AND dex_id = ? AND card_id = ?").bind(uid, dex, cardId).run();
  // A card with two Pokémon can still be in the other one's slot.
  await db
    .prepare(
      `DELETE FROM owned_copies WHERE user_id = ?1 AND card_id = ?2
         AND NOT EXISTS (SELECT 1 FROM owned_cards WHERE user_id = ?1 AND card_id = ?2)`,
    )
    .bind(uid, cardId)
    .run();
  // Keep one card featured as the sticker if any remain.
  await db
    .prepare(
      `UPDATE owned_cards SET featured = 1
       WHERE user_id = ?1 AND dex_id = ?2
         AND NOT EXISTS (SELECT 1 FROM owned_cards WHERE user_id = ?1 AND dex_id = ?2 AND featured = 1)
         AND card_id = (SELECT card_id FROM owned_cards WHERE user_id = ?1 AND dex_id = ?2 ORDER BY added_at LIMIT 1)`,
    )
    .bind(uid, dex)
    .run();
  return c.json({ ok: true });
});

app.put("/collection/:dex/featured", async (c) => {
  const dex = Number(c.req.param("dex"));
  const b = await c.req.json<{ cardId: string }>().catch(() => null);
  if (!b?.cardId) return c.json({ error: "Choose a card." }, 400);
  const db = c.env.DB;
  const uid = c.var.user.id;
  await db.batch([
    db.prepare("UPDATE owned_cards SET featured = 0 WHERE user_id = ? AND dex_id = ?").bind(uid, dex),
    db.prepare("UPDATE owned_cards SET featured = 1 WHERE user_id = ? AND dex_id = ? AND card_id = ?").bind(uid, dex, b.cardId),
  ]);
  return c.json({ ok: true });
});

/* ----------------------------------------------------------- wishlist -- */

app.use("/wishlist", requireUser);
app.use("/wishlist/*", requireUser);

app.get("/wishlist", async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT card_id AS cardId, slot_id AS slotId, card_name AS name, image, set_name AS setName, number
     FROM wishlist WHERE user_id = ? ORDER BY added_at DESC`,
  )
    .bind(c.var.user.id)
    .all();
  return c.json({ wishes: results });
});

app.put("/wishlist/:cardId", async (c) => {
  const cardId = c.req.param("cardId");
  const b = await c.req
    .json<{ slotId: number; name: string; image: string; setName?: string | null; number: string }>()
    .catch(() => null);
  if (
    !b || !CARD_ID_RE.test(cardId) || !slots.has(b.slotId) ||
    typeof b.name !== "string" || typeof b.number !== "string" ||
    typeof b.image !== "string" || !b.image.startsWith("https://assets.tcgdex.net/")
  ) {
    return c.json({ error: "That card could not be added." }, 400);
  }
  const { meta } = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO wishlist (user_id, card_id, slot_id, card_name, image, set_name, number, added_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8 WHERE (SELECT COUNT(*) FROM wishlist WHERE user_id = ?1) < ?9`,
  )
    .bind(
      c.var.user.id, cardId, b.slotId, b.name.slice(0, 80), b.image,
      typeof b.setName === "string" ? b.setName.slice(0, 80) : null, b.number.slice(0, 20), Date.now(), MAX_WISHES,
    )
    .run();
  if (!meta.changes) {
    const there = await c.env.DB.prepare("SELECT 1 FROM wishlist WHERE user_id = ? AND card_id = ?")
      .bind(c.var.user.id, cardId)
      .first();
    if (!there) return c.json({ error: `A wishlist holds up to ${MAX_WISHES} cards.` }, 409);
  }
  return c.json({ ok: true });
});

app.delete("/wishlist/:cardId", async (c) => {
  await c.env.DB.prepare("DELETE FROM wishlist WHERE user_id = ? AND card_id = ?")
    .bind(c.var.user.id, c.req.param("cardId"))
    .run();
  return c.json({ ok: true });
});

/* ------------------------------------------------------------ sharing -- */

app.use("/share", requireUser);

app.get("/share", async (c) => {
  const row = await c.env.DB.prepare("SELECT token FROM shares WHERE user_id = ?").bind(c.var.user.id).first<{ token: string }>();
  return c.json({ token: row?.token ?? null });
});

app.post("/share", async (c) => {
  // Keeps the link that already exists, if any.
  await c.env.DB.prepare("INSERT OR IGNORE INTO shares (user_id, token, created_at) VALUES (?, ?, ?)")
    .bind(c.var.user.id, randomToken(16), Date.now())
    .run();
  const row = await c.env.DB.prepare("SELECT token FROM shares WHERE user_id = ?").bind(c.var.user.id).first<{ token: string }>();
  return c.json({ token: row!.token });
});

app.delete("/share", async (c) => {
  await c.env.DB.prepare("DELETE FROM shares WHERE user_id = ?").bind(c.var.user.id).run();
  return c.json({ token: null });
});

// Public, read-only: whoever has the link sees the album, never the owner's email.
const sharedOwner = (c: Ctx) =>
  c.env.DB.prepare("SELECT u.id, u.name FROM shares s JOIN users u ON u.id = s.user_id WHERE s.token = ?")
    .bind(c.req.param("token") ?? "")
    .first<{ id: string; name: string | null }>();
const NOT_SHARED = "This album isn't shared anymore, or the link is incomplete.";

app.get("/shared/:token", async (c) => {
  const owner = await sharedOwner(c);
  if (!owner) return c.json({ error: NOT_SHARED }, 404);
  c.header("cache-control", "no-store");
  return c.json({ name: owner.name, cards: await loadCollection(c.env.DB, owner.id) });
});

// Only prices of cards in that album, so the link can't be used to look up anything else.
app.get("/shared/:token/prices", async (c) => {
  const owner = await sharedOwner(c);
  if (!owner) return c.json({ error: NOT_SHARED }, 404);
  const { results } = await c.env.DB.prepare("SELECT DISTINCT card_id AS id FROM owned_cards WHERE user_id = ?")
    .bind(owner.id)
    .all<{ id: string }>();
  c.header("cache-control", "no-store");
  return c.json(await getPrices(c.env.DB, results.map((r) => r.id), (url, ttl) => cachedJson(c, url, ttl)));
});

app.all("*", (c) => c.json({ error: "Not found" }, 404));

export default app satisfies ExportedHandler<Env>;
