import { NextResponse, type NextRequest } from "next/server";
import type { AccountType } from "@/lib/auth/types";
import { resolvePromoCodeServer } from "@/lib/commerce/pricing-server";
import type { MembershipTier } from "@/lib/commerce/types";
import { requireAuthenticatedUser } from "@/lib/membership/auth";

/** Checks a promo code for the signed-in shopper. Checkout re-checks it when the order is placed. */
export async function POST(request: NextRequest) {
  const auth = await requireAuthenticatedUser(request);
  if ("response" in auth) {
    return auth.response;
  }

  let code = "";
  try {
    const body = (await request.json()) as { code?: unknown };
    code = typeof body.code === "string" ? body.code.trim().toUpperCase().slice(0, 40) : "";
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 });
  }
  if (!code) {
    return NextResponse.json({ ok: false, error: "Enter a promo code." }, { status: 400 });
  }

  const { data: profile } = await auth.supabase
    .from("profiles")
    .select("account_type, membership_tier")
    .eq("id", auth.user.id)
    .maybeSingle();

  const promo = await resolvePromoCodeServer(code, {
    accountType: (profile?.account_type ?? "fan") as AccountType,
    membershipTier: (profile?.membership_tier ?? "free") as MembershipTier,
    userId: auth.user.id,
  });

  if (!promo?.ok) {
    return NextResponse.json({ ok: false, error: promo?.error ?? "Invalid promo code." });
  }
  return NextResponse.json({
    ok: true,
    code: promo.code,
    discountPercent: promo.discountPercent,
    label: promo.label,
  });
}
