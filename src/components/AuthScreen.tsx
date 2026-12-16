import { useState, type FormEvent } from "react";
import { api, type User } from "../api";

type Props = { google: boolean; notice: string | null; onAuthed: (u: User) => void };

export default function AuthScreen({ google, notice, onAuthed }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [error, setError] = useState<string | null>(notice);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email"));
    const password = String(f.get("password"));
    setBusy(true);
    setError(null);
    try {
      const { user } =
        mode === "login"
          ? await api.login(email, password)
          : await api.register(email, password, String(f.get("name") ?? ""));
      onAuthed(user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="cover">
      <div className="cover-art" aria-hidden="true">
        {[25, 6, 1, 7, 150, 133, 94, 143, 448].map((dex, i) => (
          <span key={dex} className="cover-slot" style={{ "--i": i } as React.CSSProperties}>
            <img src={`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dex}.png`} alt="" />
          </span>
        ))}
      </div>

      <section className="cover-panel">
        <h1 className="cover-title">
          Pokédex
          <br />
          Album
        </h1>
        <p className="cover-lede">
          One slot for every Pokémon. Stick a card in each one and fill the whole Pokédex.
        </p>

        <form className="auth-form" onSubmit={submit}>
          {mode === "register" && (
            <label>
              <span>Name</span>
              <input name="name" autoComplete="nickname" maxLength={60} placeholder="Optional" />
            </label>
          )}
          <label>
            <span>Email</span>
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            <span>Password</span>
            <input
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={mode === "register" ? 8 : undefined}
              required
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "One moment…" : mode === "login" ? "Open my album" : "Create my album"}
          </button>
        </form>

        {google && (
          <>
            <div className="or">or</div>
            <a className="btn btn-google" href="/api/auth/google">
              <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              Continue with Google
            </a>
          </>
        )}

        <p className="switch">
          {mode === "login" ? "New here?" : "Already have an album?"}{" "}
          <button
            type="button"
            className="link"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setError(null);
            }}
          >
            {mode === "login" ? "Create an album" : "Log in"}
          </button>
        </p>
      </section>
    </main>
  );
}
