import { useState, type FormEvent } from "react";
import { AppHeader } from "../../shared/components/AppHeader";
import { sendMagicLink, signOut } from "../../shared/auth/magicLink";
import { useSession } from "../../shared/auth/useSession";
import "./grocer.css";

/**
 * Grocer shell (foundation phase).
 *
 * Receipt capture, graphs and the chatbot come next; this page proves
 * the shared plumbing end to end: themes, the app header, Supabase
 * configuration state, and magic-link sign-in/out.
 */
export function Grocer() {
  const sessionState = useSession();

  return (
    <div className="grocer-page">
      <AppHeader appName="Grocer" />
      <main className="grocer-main">
        <p className="grocer-intro">
          Photograph a grocery receipt and Grocer reads every item into
          your private database.
        </p>
        {sessionState.status === "not-configured" && <NotConfiguredCard />}
        {sessionState.status === "loading" && (
          <section className="grocer-card" aria-busy="true">
            <p className="grocer-note">Checking your session…</p>
          </section>
        )}
        {sessionState.status === "signed-out" && <SignInCard />}
        {sessionState.status === "signed-in" && (
          <SignedInCard email={sessionState.user.email ?? "your account"} />
        )}
      </main>
    </div>
  );
}

/** Shown until the Supabase env vars exist in this build. */
function NotConfiguredCard() {
  return (
    <section className="grocer-card">
      <h2>Almost ready</h2>
      <p className="grocer-note">
        Grocer needs its database connected before sign-in works. The
        setup steps are in the README under “Grocer setup”.
      </p>
    </section>
  );
}

/** Email form that mails a one-time magic sign-in link. */
function SignInCard() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<
    | { kind: "idle" }
    | { kind: "sending" }
    | { kind: "sent" }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setState({ kind: "sending" });
    try {
      await sendMagicLink(email, window.location.href);
      setState({ kind: "sent" });
    } catch (error) {
      setState({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : "Could not send the sign-in link. Try again.",
      });
    }
  };

  if (state.kind === "sent") {
    return (
      <section className="grocer-card">
        <h2>Check your email</h2>
        <p className="grocer-note">
          A sign-in link is on its way to {email.trim()}. Tap it on this
          device and you will land back here, signed in.
        </p>
      </section>
    );
  }

  return (
    <section className="grocer-card">
      <h2>Sign in</h2>
      <p className="grocer-note">
        No password: we email you a one-time sign-in link.
      </p>
      <form className="grocer-form" onSubmit={handleSubmit}>
        <label className="grocer-label" htmlFor="grocer-email">
          Email
        </label>
        <input
          id="grocer-email"
          className="grocer-input"
          type="email"
          autoComplete="email"
          required
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <button
          className="grocer-button"
          type="submit"
          disabled={state.kind === "sending"}
        >
          {state.kind === "sending" ? "Sending…" : "Email me a sign-in link"}
        </button>
        {state.kind === "error" && (
          <p className="grocer-error" role="alert">
            {state.message}
          </p>
        )}
      </form>
    </section>
  );
}

/** Placeholder for the signed-in app; capture and graphs land here. */
function SignedInCard({ email }: { email: string }) {
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <section className="grocer-card">
      <h2>You are in</h2>
      <p className="grocer-note">
        Signed in as {email}. Receipt capture is the next step — this
        foundation only proves sign-in and the database plumbing.
      </p>
      <button
        className="grocer-button grocer-button-secondary"
        type="button"
        disabled={signingOut}
        onClick={handleSignOut}
      >
        {signingOut ? "Signing out…" : "Sign out"}
      </button>
    </section>
  );
}
