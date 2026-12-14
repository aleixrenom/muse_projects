import { useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient, isSupabaseConfigured } from "../db/supabaseClient";

/**
 * The signed-in state of the current page.
 *
 * - `not-configured`: Supabase env vars missing in this build.
 * - `loading`: session is being restored from storage.
 * - `signed-out` / `signed-in`: settled states.
 */
export type SessionState =
  | { status: "not-configured"; session: null; user: null }
  | { status: "loading"; session: null; user: null }
  | { status: "signed-out"; session: null; user: null }
  | { status: "signed-in"; session: Session; user: User };

/**
 * Tracks the Supabase session: restores it on mount (including the
 * session a magic link lands with) and follows later sign-in/out.
 */
export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>(() =>
    isSupabaseConfigured
      ? { status: "loading", session: null, user: null }
      : { status: "not-configured", session: null, user: null },
  );

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (supabase === null) return;

    let cancelled = false;
    const applySession = (session: Session | null) => {
      if (cancelled) return;
      setState(
        session === null
          ? { status: "signed-out", session: null, user: null }
          : { status: "signed-in", session, user: session.user },
      );
    };

    void supabase.auth
      .getSession()
      .then(({ data }) => applySession(data.session));
    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, session) => applySession(session),
    );

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, []);

  return state;
}
