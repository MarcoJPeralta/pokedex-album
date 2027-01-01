import { useEffect, useRef, useState } from "react";
import { api } from "../api";

export default function ShareDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(call: () => Promise<{ token: string | null }>) {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      setToken((await call()).token);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    ref.current?.showModal();
    api
      .share()
      .then((r) => setToken(r.token))
      .catch((e) => setError((e as Error).message));
  }, []);

  const link = token ? `${location.origin}/shared/${token}` : "";

  return (
    <dialog
      ref={ref}
      className="share"
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <div className="share-body">
        <h2 id="share-title">Share my album</h2>
        <p>
          Anyone with the link can see your name, your cards and what they're worth. They can't change anything, and
          they don't see your email.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {token && (
          <>
            <input
              className="share-link"
              readOnly
              value={link}
              aria-label="Link to your album"
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              className="btn btn-primary"
              onClick={() =>
                navigator.clipboard
                  .writeText(link)
                  .then(() => setCopied(true))
                  .catch(() => setError("The link couldn't be copied. Select it and copy it yourself."))
              }
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => void run(api.stopSharing)}>
              Stop sharing
            </button>
          </>
        )}
        {token === null && (
          <button className="btn btn-primary" disabled={busy} onClick={() => void run(api.startSharing)}>
            Create link
          </button>
        )}
        <button className="link" onClick={() => ref.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
