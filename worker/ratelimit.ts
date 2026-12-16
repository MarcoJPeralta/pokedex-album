// Attempt counting in D1. Exact across all Cloudflare locations, unlike per-colo counters.

export type Limit = { key: string; max: number; windowMs: number };

const MIN = 60_000;
export const LIMITS = {
  loginEmail: (email: string): Limit => ({ key: `login-email:${email}`, max: 5, windowMs: 15 * MIN }),
  loginIp: (ip: string): Limit => ({ key: `login-ip:${ip}`, max: 30, windowMs: 15 * MIN }),
  registerIp: (ip: string): Limit => ({ key: `register-ip:${ip}`, max: 10, windowMs: 60 * MIN }),
};

/** Seconds until the first limit that is already used up frees a slot, or 0 if none are. */
export async function retryAfter(db: D1Database, limits: Limit[]): Promise<number> {
  const now = Date.now();
  const rows = await db.batch<{ n: number; oldest: number | null }>(
    limits.map((l) =>
      db
        .prepare("SELECT COUNT(*) AS n, MIN(at) AS oldest FROM auth_attempts WHERE key = ? AND at > ?")
        .bind(l.key, now - l.windowMs),
    ),
  );
  let wait = 0;
  rows.forEach((r, i) => {
    const { n, oldest } = r.results[0] ?? { n: 0, oldest: null };
    if (n >= limits[i].max && oldest != null) {
      wait = Math.max(wait, Math.ceil((oldest + limits[i].windowMs - now) / 1000));
    }
  });
  return wait;
}

export async function record(db: D1Database, keys: string[]): Promise<void> {
  const now = Date.now();
  await db.batch(keys.map((k) => db.prepare("INSERT INTO auth_attempts (key, at) VALUES (?, ?)").bind(k, now)));
}

export async function clear(db: D1Database, key: string): Promise<void> {
  await db.prepare("DELETE FROM auth_attempts WHERE key = ?").bind(key).run();
}

/** Drop rows older than the longest window so the table stays small. */
export async function prune(db: D1Database): Promise<void> {
  await db.prepare("DELETE FROM auth_attempts WHERE at < ?").bind(Date.now() - 2 * 60 * MIN).run();
}

export function tooMany(seconds: number): string {
  const mins = Math.ceil(seconds / 60);
  return `Too many attempts. Try again in ${mins} ${mins === 1 ? "minute" : "minutes"}.`;
}
