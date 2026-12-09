import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/membership/auth";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

/**
 * Changes the signed-in user's password and clears the forced-change flag in
 * one server-side step, so the flag can only be cleared by actually setting a
 * new password (app_metadata is not writable from the browser).
 */
export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if ("response" in auth) {
    return auth.response;
  }

  const service = createSupabaseServiceClient();
  if (!service) {
    return NextResponse.json({ error: "Password changes are temporarily unavailable." }, { status: 503 });
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
  }
  if (password.length > 72) {
    return NextResponse.json({ error: "Password must be 72 characters or fewer." }, { status: 400 });
  }

  const { error } = await service.auth.admin.updateUserById(auth.user.id, {
    password,
    app_metadata: { must_change_password: false },
    user_metadata: { must_change_password: false },
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
