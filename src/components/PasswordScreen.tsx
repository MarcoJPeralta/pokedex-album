import { useState, type FormEvent } from "react";

type Props = { intro?: string; cancelLabel: string; onSave: (password: string) => Promise<void>; onCancel: () => void };

/** Choose a password, from a reset link or for an account that only has Google. */
export default function PasswordScreen({ intro, cancelLabel, onSave, onCancel }: Props) {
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
      await onSave(password);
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
          Your
          <br />
          password
        </h1>
        {intro && <p className="cover-lede">{intro}</p>}
        <form className="auth-form" onSubmit={submit}>
          <label>
            <span>Password (at least 8 characters)</span>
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
            {cancelLabel}
          </button>
        </p>
      </section>
    </main>
  );
}
