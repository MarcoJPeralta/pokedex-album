import { useEffect, useState } from "react";
import { api, type User } from "./api";
import AuthScreen from "./components/AuthScreen";
import Album from "./components/Album";

const OAUTH_ERRORS: Record<string, string> = {
  google_failed: "Google sign-in didn't finish. Try again.",
  google_unverified: "Your Google email isn't verified. Verify it with Google, or sign up with email.",
  google_unavailable: "Google sign-in isn't set up yet. Use email and password.",
};

export default function App() {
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

  if (user === undefined) return <div className="boot" aria-busy="true" />;
  if (!user) return <AuthScreen google={google} notice={notice} onAuthed={setUser} />;
  return (
    <Album
      user={user}
      onLogout={async () => {
        await api.logout();
        setUser(null);
      }}
    />
  );
}
