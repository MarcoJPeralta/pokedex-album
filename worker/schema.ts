// Database schema. Applied idempotently on the first request each isolate serves,
// so a fresh D1 database (local or remote) needs no manual migration step.
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT,
    password_hash TEXT,
    google_sub TEXT UNIQUE,
    created_at INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id)`,
  // Single-use links to choose a new password. Only the token's hash is stored.
  `CREATE TABLE IF NOT EXISTS password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  )`,
  // One row per card a user owns. A Pokémon counts as collected when it has at least one row.
  `CREATE TABLE IF NOT EXISTS owned_cards (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    dex_id INTEGER NOT NULL,
    card_id TEXT NOT NULL,
    card_name TEXT NOT NULL,
    image TEXT NOT NULL,
    set_name TEXT,
    featured INTEGER NOT NULL DEFAULT 0,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, dex_id, card_id)
  )`,
  // How many copies of each version (normal, reverse, 1st edition...) a user has. A card in
  // owned_cards with no rows here is one copy of its main version.
  `CREATE TABLE IF NOT EXISTS owned_copies (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_id TEXT NOT NULL,
    variant TEXT NOT NULL,
    quantity INTEGER NOT NULL,
    PRIMARY KEY (user_id, card_id, variant)
  )`,
  // Cards a user wants but doesn't have yet. slot_id is the album slot they belong to.
  `CREATE TABLE IF NOT EXISTS wishlist (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    card_id TEXT NOT NULL,
    slot_id INTEGER NOT NULL,
    card_name TEXT NOT NULL,
    image TEXT NOT NULL,
    set_name TEXT,
    number TEXT NOT NULL,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, card_id)
  )`,
  // View-only links to an album, at most one per user. Deleting the row turns the link off.
  `CREATE TABLE IF NOT EXISTS shares (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
  )`,
  // Market prices shared by all users, see worker/prices.ts.
  `CREATE TABLE IF NOT EXISTS card_prices (
    card_id TEXT PRIMARY KEY,
    variants TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
  )`,
  // Failed logins and sign-ups, keyed like "login-email:a@b.c" or "login-ip:1.2.3.4".
  `CREATE TABLE IF NOT EXISTS auth_attempts (
    key TEXT NOT NULL,
    at INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS auth_attempts_key_at ON auth_attempts(key, at)`,
];

let ready: Promise<void> | null = null;

export function ensureSchema(db: D1Database): Promise<void> {
  ready ??= db
    .batch(SCHEMA.map((sql) => db.prepare(sql)))
    .then(() => undefined)
    .catch((err) => {
      ready = null;
      throw err;
    });
  return ready;
}
