import { NextResponse, type NextRequest } from "next/server";
import type { OrderPayment } from "@/lib/commerce/types";
import { PRO_CHECKOUT_TYPE } from "@/data/pro-membership";
import { verifyPayMongoWebhookSignature } from "@/lib/paymongo/client";
import {
  extractFailureReason,
  extractPaidAmount,
  isWebhookTimestampFresh,
  paidAmountMatchesOrder,
} from "@/lib/paymongo/webhook";
import { getPayMongoWebhookSecret } from "@/lib/paymongo/config";
import { activateProMembership } from "@/lib/pro/service";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

type PayMongoWebhookEvent = {
  data?: {
    id?: string;
    attributes?: {
      type?: string;
      data?: {
        id?: string;
        attributes?: {
          metadata?: Record<string, string> | null;
          amount?: number | null;
          currency?: string | null;
          payments?: { id?: string; attributes?: { amount?: number | null; currency?: string | null } }[] | null;
          payment_intent_id?: string | null;
          status?: string;
          failed_message?: string | null;
          failed_code?: string | null;
          source?: { type?: string | null } | null;
        };
      };
    };
  };
};

async function markOrderPaid(input: {
  orderId: string;
  paymongoPaymentId?: string;
  /** Amount PayMongo reports as paid; null when the event does not carry it. */
  paid: { amountCentavos: number; currency: string } | null;
}): Promise<{
  ok: boolean;
  error?: string;
  amountMismatch?: boolean;
  userId?: string;
  isProCheckout?: boolean;
}> {
  const supabase = createSupabaseServiceClient();
  if (!supabase) {
    return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured." };
  }

  const { data: orderRow, error: fetchError } = await supabase
    .from("orders")
    .select("id, user_id, order_number, status, payment, items, total")
    .eq("id", input.orderId)
    .maybeSingle();

  if (fetchError) {
    return { ok: false, error: fetchError.message };
  }
  if (!orderRow) {
    return { ok: false, error: `Order ${input.orderId} not found.` };
  }

  const existingPayment = orderRow.payment as OrderPayment;

  // Never mark an order paid for less than it costs.
  if (input.paid && !paidAmountMatchesOrder(input.paid, Number(orderRow.total))) {
    console.error(
      `PayMongo amount mismatch for order ${input.orderId}: paid ${input.paid.amountCentavos} ${input.paid.currency}, expected ${Math.round(Number(orderRow.total) * 100)} PHP centavos.`,
    );
    return { ok: false, amountMismatch: true, error: "Paid amount does not match the order total." };
  }
  const items = (orderRow.items as { productSlug?: string }[] | null) ?? [];
  const isProCheckout =
    items.some((item) => item.productSlug === "juegotodo-pro") ||
    String(orderRow.order_number ?? "").startsWith("JT-PRO-");

  // Idempotent — webhooks can be delivered more than once.
  if (existingPayment.status === "approved") {
    if (isProCheckout) {
      const activated = await activateProMembership({
        userId: orderRow.user_id,
        orderId: input.orderId,
        provider: "paymongo",
        paymentStatus: "paid",
        extendFromExisting: true,
      });
      if (!activated.ok) {
        return { ok: false, error: activated.error };
      }
    }
    return { ok: true, userId: orderRow.user_id, isProCheckout };
  }

  const now = new Date().toISOString();
  const payment: OrderPayment = {
    ...existingPayment,
    status: "approved",
    verifiedAt: now,
    provider: "paymongo",
    paymongoPaymentId: input.paymongoPaymentId ?? existingPayment.paymongoPaymentId,
  };

  const { error: updateError } = await supabase
    .from("orders")
    .update({ status: "payment_received", payment })
    .eq("id", input.orderId);

  if (updateError) {
    return { ok: false, error: updateError.message };
  }

  if (isProCheckout) {
    const activated = await activateProMembership({
      userId: orderRow.user_id,
      orderId: input.orderId,
      provider: "paymongo",
      paymentStatus: "paid",
      extendFromExisting: true,
    });
    if (!activated.ok) {
      return { ok: false, error: activated.error };
    }
  } else {
    await supabase.from("notifications").insert({
      user_id: orderRow.user_id,
      title: "Payment Confirmed",
      body: `Payment for order ${orderRow.order_number} was received via PayMongo. We're preparing your order.`,
    });
  }

  return { ok: true, userId: orderRow.user_id, isProCheckout };
}

/**
 * Record a failed attempt on the order so staff can see why it is stuck. The
 * order stays pending: the buyer can still retry on PayMongo's page.
 */
async function recordPaymentFailure(input: {
  orderId?: string;
  paymentIntentId?: string | null;
  paymongoPaymentId?: string;
  reason: string;
}): Promise<{ ok: boolean; error?: string; skipped?: string }> {
  const supabase = createSupabaseServiceClient();
  if (!supabase) {
    return { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured." };
  }

  let query = supabase.from("orders").select("id, user_id, order_number, payment").limit(1);
  if (input.orderId) {
    query = query.eq("id", input.orderId);
  } else if (input.paymentIntentId) {
    query = query.eq("payment->>paymongoPaymentIntentId", input.paymentIntentId);
  } else {
    return { ok: true, skipped: "no order reference" };
  }

  const { data, error } = await query.maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: true, skipped: "order not found" };

  const existing = data.payment as OrderPayment;
  if (existing.status === "approved") return { ok: true, skipped: "already paid" };

  const payment: OrderPayment = {
    ...existing,
    lastFailure: {
      at: new Date().toISOString(),
      reason: input.reason,
      paymongoPaymentId: input.paymongoPaymentId,
    },
  };
  const { error: updateError } = await supabase.from("orders").update({ payment }).eq("id", data.id);
  if (updateError) return { ok: false, error: updateError.message };

  await supabase.from("notifications").insert({
    user_id: data.user_id,
    title: "Payment Didn't Go Through",
    body: `Payment for order ${data.order_number} failed (${input.reason}). Your order is saved — you can try again or use another method.`,
  });
  return { ok: true };
}

export async function POST(request: NextRequest) {
  if (!getPayMongoWebhookSecret()) {
    return NextResponse.json({ error: "Webhook secret not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("paymongo-signature");

  if (!verifyPayMongoWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });
  }
  if (!isWebhookTimestampFresh(signature)) {
    return NextResponse.json({ error: "Webhook timestamp outside the accepted window." }, { status: 400 });
  }

  let event: PayMongoWebhookEvent;
  try {
    event = JSON.parse(rawBody) as PayMongoWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Invalid payload." }, { status: 400 });
  }

  const eventType = event.data?.attributes?.type ?? "";
  const resource = event.data?.attributes?.data;
  const metadata = resource?.attributes?.metadata ?? {};
  const orderId = metadata?.order_id;
  const checkoutType = metadata?.type;

  switch (eventType) {
    case "checkout_session.payment.paid":
    case "payment.paid": {
      if (!orderId) {
        return NextResponse.json({ received: true, skipped: "no order_id metadata" });
      }
      const paymentId =
        eventType === "payment.paid"
          ? resource?.id
          : resource?.attributes?.payments?.[0]?.id;
      const result = await markOrderPaid({
        orderId,
        paymongoPaymentId: paymentId,
        paid: extractPaidAmount(eventType, resource),
      });
      if (!result.ok) {
        // Amount mismatches are permanent: 4xx so PayMongo does not retry forever.
        return NextResponse.json({ error: result.error }, { status: result.amountMismatch ? 422 : 500 });
      }

      // Metadata type is authoritative when present; order items are the fallback.
      if (checkoutType === PRO_CHECKOUT_TYPE && !result.isProCheckout && result.userId) {
        const activated = await activateProMembership({
          userId: result.userId,
          orderId,
          provider: "paymongo",
          paymentStatus: "paid",
          extendFromExisting: true,
        });
        if (!activated.ok) {
          return NextResponse.json({ error: activated.error }, { status: 500 });
        }
      }

      return NextResponse.json({ received: true, pro: Boolean(result.isProCheckout) });
    }

    case "payment.failed": {
      const result = await recordPaymentFailure({
        orderId,
        paymentIntentId: resource?.attributes?.payment_intent_id,
        paymongoPaymentId: resource?.id,
        reason: extractFailureReason(resource?.attributes),
      });
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: 500 });
      }
      return NextResponse.json({ received: true, failureRecorded: !result.skipped, skipped: result.skipped });
    }

    default:
      return NextResponse.json({ received: true, ignored: eventType });
  }
}
