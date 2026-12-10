"use client";

import { useEffect, useState } from "react";
import { getSupabaseAnonKey, getSupabaseUrl, isSupabaseConfigured } from "@/lib/supabase/env";

type ProviderState = "checking" | "enabled" | "disabled";

let cachedState: ProviderState | null = null;

/** Asks Supabase whether Google sign-in is switched on, so the button only shows when it works. */
async function fetchGoogleEnabled(): Promise<ProviderState> {
  if (cachedState) return cachedState;
  if (!isSupabaseConfigured()) return "disabled";
  try {
    const response = await fetch(`${getSupabaseUrl()}/auth/v1/settings`, {
      headers: { apikey: getSupabaseAnonKey() },
    });
    const settings = (await response.json()) as { external?: Record<string, boolean> };
    cachedState = settings.external?.google ? "enabled" : "disabled";
  } catch {
    cachedState = "disabled";
  }
  return cachedState;
}

/**
 * "Continue with Google" for both sign in and create account. Google returns to
 * /auth/callback, which creates the Juego Todo profile on first sign-in.
 */
export function GoogleAuthButton({ nextPath, intent }: { nextPath: string; intent: "login" | "register" }) {
  const [state, setState] = useState<ProviderState>(cachedState ?? "checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchGoogleEnabled().then((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
    };
  }, []);

  if (state !== "enabled") return null;

  async function handleClick() {
    setBusy(true);
    setError(null);
    try {
      const { createSupabaseBrowserClient } = await import("@/lib/supabase/client");
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`;
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo, queryParams: { prompt: "select_account" } },
      });
      if (oauthError) throw oauthError;
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Couldn't open Google sign-in.");
      setBusy(false);
    }
  }

  return (
    <div className="mt-6">
      <div className="text-sm font-semibold">
        <button
          className="inline-flex min-h-12 w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white px-4 text-zinc-900 transition hover:bg-zinc-100 disabled:cursor-wait disabled:opacity-70"
          disabled={busy}
          onClick={() => void handleClick()}
          type="button"
        >
          <GoogleMark />
          {busy ? "Opening Google…" : intent === "register" ? "Sign up with Google" : "Continue with Google"}
        </button>
      </div>
      {error ? <p className="mt-2 text-xs text-red-300">{error}</p> : null}
      <div className="mt-6 flex items-center gap-3 text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-zinc-500">
        <span className="h-px flex-1 bg-white/10" />
        or use email
        <span className="h-px flex-1 bg-white/10" />
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg aria-hidden height="18" viewBox="0 0 48 48" width="18">
      <path
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
        fill="#FFC107"
      />
      <path
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
        fill="#FF3D00"
      />
      <path
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
        fill="#4CAF50"
      />
      <path
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
        fill="#1976D2"
      />
    </svg>
  );
}
