import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient, createSupabaseTokenClient } from "@/lib/supabase/server";

export type RequestSupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * Resolve the signed-in user for an API request, from the session cookie or,
 * failing that, an `Authorization: Bearer <access token>` header.
 *
 * The returned client always acts as that user: with a bearer token it carries
 * the token, so RLS sees auth.uid() instead of the anonymous role. (Previously
 * the cookie-less client was returned, so token-only requests silently ran as
 * anon and failed RLS / function grants.)
 */
export async function resolveRequestUser(
  request?: Request,
): Promise<{ user: User; supabase: RequestSupabaseClient } | null> {
  const cookieClient = await createSupabaseServerClient();
  const {
    data: { user: cookieUser },
  } = await cookieClient.auth.getUser();
  if (cookieUser) {
    return { user: cookieUser, supabase: cookieClient };
  }

  const header = request?.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;

  const {
    data: { user: tokenUser },
  } = await cookieClient.auth.getUser(token);
  if (!tokenUser) return null;

  return { user: tokenUser, supabase: createSupabaseTokenClient(token) as unknown as RequestSupabaseClient };
}
