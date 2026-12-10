import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function validatePromoCodeServer(code: string, userId: string | null) {
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    return { invalid: true as const, reason: "Enter a promo code." };
  }

  if (!isSupabaseConfigured()) {
    if (!/^JT10-[A-Z0-9]{8,20}$/.test(normalized)) {
      return { invalid: true as const, reason: "Invalid promo code format." };
    }
    return { invalid: false as const, discountPercent: 10, code: normalized };
  }

  const service = createSupabaseServiceClient();
  if (!service) {
    return { invalid: true as const, reason: "Promo validation unavailable." };
  }

  const { data, error } = await service.from("promo_codes").select("*").eq("code", normalized).maybeSingle();
  if (error) return { invalid: true as const, reason: error.message };
  if (!data) return { invalid: true as const, reason: "Promo code not found." };
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    return { invalid: true as const, reason: "Promo code expired." };
  }
  if (data.reusable) {
    return {
      invalid: false as const,
      discountPercent: Number(data.discount_percent) || 10,
      code: normalized,
      label: data.label || `${Number(data.discount_percent)}% off`,
    };
  }
  if (data.redeemed) return { invalid: true as const, reason: "Promo code already used." };
  if (data.user_id && userId && data.user_id !== userId) {
    return { invalid: true as const, reason: "Promo code is not assigned to this account." };
  }
  if (data.expires_at && new Date(data.expires_at) < new Date()) {
    return { invalid: true as const, reason: "Promo code expired." };
  }

  return {
    invalid: false as const,
    discountPercent: Number(data.discount_percent) || 10,
    code: normalized,
    label: data.label || undefined,
  };
}

/** Returns true when a promo row was claimed, false when none matched (already used or not a stored code). */
export async function redeemPromoCodeServer(code: string, userId: string, orderId?: string): Promise<boolean> {
  const service = createSupabaseServiceClient();
  if (!service) return false;

  const normalized = code.trim().toUpperCase();

  // Shared codes are never used up.
  const { data: shared } = await service
    .from("promo_codes")
    .select("reusable")
    .eq("code", normalized)
    .maybeSingle();
  if (shared?.reusable) return true;

  const { data, error } = await service
    .from("promo_codes")
    .update({
      redeemed: true,
      redeemed_at: new Date().toISOString(),
      user_id: userId,
      order_id: orderId ?? null,
    })
    .eq("code", normalized)
    .eq("redeemed", false)
    .select("code");

  if (error) throw new Error(error.message);
  return (data?.length ?? 0) > 0;
}

const WELCOME_CODE_PATTERN = /^JT10-[A-Z0-9]{8,20}$/;

/**
 * Issue the one-time welcome code for a user. Each user gets at most one
 * welcome code ever; an existing code is returned instead of creating another,
 * and redeemed codes are never reset.
 */
export async function issueWelcomePromoCode(
  userId: string,
  code: string,
): Promise<{ code: string; redeemed: boolean } | null> {
  const service = createSupabaseServiceClient();
  if (!service) return null;

  const normalized = code.trim().toUpperCase();
  if (!WELCOME_CODE_PATTERN.test(normalized)) {
    throw new Error("Invalid promo code format.");
  }

  const { data: existing, error: existingError } = await service
    .from("promo_codes")
    .select("code, redeemed")
    .eq("user_id", userId)
    .like("code", "JT10-%")
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (existingError) throw new Error(existingError.message);
  if (existing) {
    return { code: existing.code, redeemed: Boolean(existing.redeemed) };
  }

  // Plain insert: never overwrite (and so never un-redeem) an existing code.
  const { error } = await service.from("promo_codes").insert({
    code: normalized,
    user_id: userId,
    discount_percent: 10,
    redeemed: false,
  });
  if (error) {
    throw new Error(error.code === "23505" ? "Promo code is already in use." : error.message);
  }
  return { code: normalized, redeemed: false };
}
