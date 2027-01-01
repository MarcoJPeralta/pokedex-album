import { useEffect, useState } from "react";
import { api, type User } from "./api";
import AuthScreen from "./components/AuthScreen";
import Album from "./components/Album";
import PasswordScreen from "./components/PasswordScreen";

const OAUTH_ERRORS: Record<string, string> = {
  google_failed: "Google sign-in didn't finish. Try again.",
  google_unverified: "Your Google email isn't verified. Verify it with Google, or sign up with email.",
  google_unavailable: "Google sign-in isn't set up yet. Use email and password.",
};

// Albums shared by someone else: /shared/<token>. Works without an account.
const sharedToken = /^\/shared\/([\w-]+)\/?$/.exec(location.pathname)?.[1];

// Reset links look like /#reset=<token>. The part after # never reaches server logs.
const resetToken = () => /^#reset=([\w-]+)$/.exec(location.hash)?.[1] ?? null;

// Google sign-in lands here after turning off the account's old password.
const wantsPassword = () => location.hash === "#set-password";

export default function App() {
  return sharedToken ? <Album shared={sharedToken} /> : <OwnAlbum />;
}

function OwnAlbum() {
  const [reset, setReset] = useState(resetToken);
  const [setting, setSetting] = useState(wantsPassword);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [google, setGoogle] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const err = params.get("error");
    if (err) {
      setNotice(OAUTH_ERRORS[err] ?? "Sign-in didn't finish. Try again.");
      history.replaceState(null, "", "/");
    }
    api
      .me()
      .then((r) => {
        setUser(r.user);
        setGoogle(r.providers.google);
      })
      .catch(() => setUser(null));
  }, []);

  useEffect(() => {
    const onHash = () => {
      setReset(resetToken());
      setSetting(wantsPassword());
    };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const closePassword = () => {
    history.replaceState(null, "", "/");
    setReset(null);
    setSetting(false);
  };

  if (user === undefined) return <div className="boot" aria-busy="true" />;
  if (reset) {
    return (
      <PasswordScreen
        key={reset}
        cancelLabel="Go to log in"
        onSave={async (password) => {
          setUser((await api.resetPassword(reset, password)).user);
          closePassword();
        }}
        onCancel={closePassword}
      />
    );
  }
  if (!user) return <AuthScreen google={google} notice={notice} onAuthed={setUser} />;
  if (setting && user.hasPassword === false) {
    return (
      <PasswordScreen
        intro="You can always log in with Google. To log in with your email too, type the password you had before or a new one."
        cancelLabel="Skip, just use Google"
        onSave={async (password) => {
          setUser((await api.setPassword(password)).user);
          closePassword();
        }}
        onCancel={closePassword}
      />
    );
  }
  return (
    <Album
      user={user}
      onSetPassword={() => setSetting(true)}
      onLogout={async () => {
        await api.logout();
        setUser(null);
      }}
    />
  );
}
