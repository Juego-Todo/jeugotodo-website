import type { AccountType } from "@/lib/auth/types";
import { resolvePromoCode } from "@/lib/commerce/pricing";
import type { CheckoutDraft, MembershipTier } from "@/lib/commerce/types";

type PromoCheck =
  | { ok: true; draft: Pick<CheckoutDraft, "promoCode" | "promoDiscountPercent" | "promoLabel"> }
  | { ok: false; error: string };

/**
 * Check a promo code: built-in codes locally, anything else with the server
 * (database codes are never shipped to the browser).
 */
export async function checkPromoCode(
  rawCode: string,
  context: { accountType?: AccountType; membershipTier?: MembershipTier; userId?: string | null },
): Promise<PromoCheck> {
  const code = rawCode.trim().toUpperCase();
  if (!code) return { ok: false, error: "Enter a promo code." };

  const local = resolvePromoCode(code, context);
  if (local?.ok) {
    return { ok: true, draft: { promoCode: local.code, promoDiscountPercent: undefined, promoLabel: undefined } };
  }
  if (local && local.error !== "Invalid promo code.") {
    return { ok: false, error: local.error };
  }
  if (!context.userId) {
    return { ok: false, error: "Sign in to use this code." };
  }

  try {
    const response = await fetch("/api/promo/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const payload = (await response.json().catch(() => null)) as
      | { ok?: boolean; code?: string; discountPercent?: number; label?: string; error?: string }
      | null;
    if (payload?.ok && payload.code && payload.discountPercent) {
      return {
        ok: true,
        draft: { promoCode: payload.code, promoDiscountPercent: payload.discountPercent, promoLabel: payload.label },
      };
    }
    return { ok: false, error: payload?.error ?? "Invalid promo code." };
  } catch {
    return { ok: false, error: "Couldn't check the code. Try again." };
  }
}
