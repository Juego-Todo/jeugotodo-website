// Server-only: releases unpaid PayMongo orders after they time out.
import { isStalePendingOrder, PENDING_ORDER_TTL_MS } from "@/lib/commerce/checkout-flow";
import type { OrderPayment } from "@/lib/commerce/types";
import { expirePayMongoCheckoutSession } from "@/lib/paymongo/client";
import { isPayMongoConfigured } from "@/lib/paymongo/config";
import type { createSupabaseServiceClient } from "@/lib/supabase/service";

type ServiceClient = NonNullable<ReturnType<typeof createSupabaseServiceClient>>;

export type ExpireOrdersResult = { expired: number; promoCodesReleased: number; errors: string[] };

/**
 * Cancel PayMongo orders still unpaid after PENDING_ORDER_TTL_MS, close their
 * hosted checkout and give back any single-use promo code they reserved.
 */
export async function expireStalePendingOrders(
  service: ServiceClient,
  options: { limit?: number; now?: Date } = {},
): Promise<ExpireOrdersResult> {
  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - PENDING_ORDER_TTL_MS).toISOString();
  const result: ExpireOrdersResult = { expired: 0, promoCodesReleased: 0, errors: [] };

  const { data, error } = await service
    .from("orders")
    .select("id, status, created_at, payment, promo_code")
    .eq("status", "pending")
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(options.limit ?? 100);

  if (error) {
    result.errors.push(error.message);
    return result;
  }

  for (const row of data ?? []) {
    const payment = row.payment as OrderPayment | null;
    if (!payment || !isStalePendingOrder({ status: row.status, created_at: row.created_at, payment }, now)) {
      continue;
    }

    const expiredAt = now.toISOString();
    // Only flip rows that are still unpaid, so a webhook that just landed wins.
    const { data: updated, error: updateError } = await service
      .from("orders")
      .update({ status: "cancelled", payment: { ...payment, status: "rejected", expiredAt } })
      .eq("id", row.id)
      .eq("status", "pending")
      .select("id");
    if (updateError) {
      result.errors.push(`${row.id}: ${updateError.message}`);
      continue;
    }
    if (!updated?.length) continue;
    result.expired += 1;

    if (payment.paymongoCheckoutSessionId && isPayMongoConfigured()) {
      const closed = await expirePayMongoCheckoutSession(payment.paymongoCheckoutSessionId);
      if (!closed.ok && closed.error) result.errors.push(`${row.id}: ${closed.error}`);
    }

    if (row.promo_code) {
      const { data: released, error: promoError } = await service
        .from("promo_codes")
        .update({ redeemed: false, redeemed_at: null, order_id: null })
        .eq("order_id", row.id)
        .eq("redeemed", true)
        .select("code");
      if (promoError) result.errors.push(`${row.id}: ${promoError.message}`);
      result.promoCodesReleased += released?.length ?? 0;
    }
  }

  return result;
}
