import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseAnonKey, getSupabaseUrl, isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchSupabaseWithTimeout } from "@/lib/supabase/fetch";
import type { Database } from "@/lib/supabase/types";

export async function createSupabaseServerClient() {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured.");
  }

  const cookieStore = await cookies();

  return createServerClient<Database>(getSupabaseUrl(), getSupabaseAnonKey(), {
    global: {
      fetch: fetchSupabaseWithTimeout,
    },
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components may not be able to set cookies.
        }
      },
    },
  });
}

/**
 * Server client that acts as the user behind a bearer access token. Use it when
 * a request is authenticated by an Authorization header instead of cookies, so
 * RLS sees that user (auth.uid()) rather than the anonymous role.
 */
export function createSupabaseTokenClient(accessToken: string) {
  if (!isSupabaseConfigured()) {
    throw new Error("Supabase is not configured.");
  }

  return createServerClient<Database>(getSupabaseUrl(), getSupabaseAnonKey(), {
    global: {
      fetch: fetchSupabaseWithTimeout,
      headers: { Authorization: `Bearer ${accessToken}` },
    },
    cookies: {
      getAll() {
        return [];
      },
      setAll() {},
    },
  });
}
