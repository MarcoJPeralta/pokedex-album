import { useState, type FormEvent } from "react";
import { api, type User } from "../api";

type Props = { token: string; onDone: (u: User) => void; onCancel: () => void };

export default function ResetScreen({ token, onDone, onCancel }: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const password = String(f.get("password"));
    if (password !== String(f.get("repeat"))) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      onDone((await api.resetPassword(token, password)).user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="cover">
      <section className="cover-panel">
        <h1 className="cover-title">
          New
          <br />
          password
        </h1>
        <form className="auth-form" onSubmit={submit}>
          <label>
            <span>New password (at least 8 characters)</span>
            <input name="password" type="password" autoComplete="new-password" minLength={8} required />
          </label>
          <label>
            <span>Repeat it</span>
            <input name="repeat" type="password" autoComplete="new-password" minLength={8} required />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "One moment…" : "Save and open my album"}
          </button>
        </form>
        <p className="switch">
          <button type="button" className="link" onClick={onCancel}>
            Go to log in
          </button>
        </p>
      </section>
    </main>
  );
}
