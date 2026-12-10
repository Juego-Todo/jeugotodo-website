import { randomUUID } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { validateCartInput } from "@/lib/commerce/cart-validation";
import { calculateLineItemsServer } from "@/lib/commerce/pricing-server";
import { userHasActiveProMembership } from "@/lib/pro/entitlement";
import { generatePaymentReference } from "@/lib/commerce/pricing";
import { generateOrderNumber } from "@/lib/commerce/order-number";
import { redeemPromoCodeServer } from "@/lib/platform/promo-server";
import type { CartItem, MembershipTier, OrderPayment, PaymentMethod, ShippingAddress } from "@/lib/commerce/types";
import type { AccountType } from "@/lib/auth/types";
import {
  applyFulfillment,
  isOnlinePaymentMethod,
  needsShippingAddress,
  nonShippingAddress,
  payMongoMethodOnly,
  payMongoMethodsFor,
  resolveFulfillment,
} from "@/lib/commerce/checkout-flow";
import { expireStalePendingOrders } from "@/lib/commerce/expire-orders";
import { createPayMongoCheckoutSession, type PayMongoLineItem } from "@/lib/paymongo/client";
import { getSiteUrl, isPayMongoConfigured } from "@/lib/paymongo/config";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

/** PayMongo refuses checkouts below ₱20. */
const PAYMONGO_MINIMUM_PHP = 20;

type CheckoutRequestBody = {
  cart?: CartItem[];
  address?: ShippingAddress;
  paymentMethod?: PaymentMethod;
  promoCode?: string;
  fulfillment?: "ship" | "pickup";
};

export async function POST(request: NextRequest) {
  // When Supabase or PayMongo is not configured, tell the client to use the
  // existing local/manual order flow instead of failing.
  if (!isSupabaseConfigured() || !isPayMongoConfigured()) {
    return NextResponse.json({ configured: false });
  }

  let body: CheckoutRequestBody;
  try {
    body = (await request.json()) as CheckoutRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { cart, paymentMethod, promoCode } = body;
  const fulfillment = resolveFulfillment(body.fulfillment, paymentMethod);

  const cartError = validateCartInput(cart);
  if (cartError || !Array.isArray(cart)) {
    return NextResponse.json({ error: cartError ?? "Cart is empty." }, { status: 400 });
  }
  if (!isOnlinePaymentMethod(paymentMethod)) {
    return NextResponse.json(
      { error: "This payment method is verified manually.", configured: false },
      { status: 200 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Orders are written only by the server (no client INSERT policy on public.orders).
  const service = createSupabaseServiceClient();

  if (!user) {
    return NextResponse.json({ error: "You must be signed in to check out." }, { status: 401 });
  }
  if (!service) {
    return NextResponse.json({ error: "Server payment processing is unavailable." }, { status: 503 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, email, account_type, membership_tier, phone")
    .eq("id", user.id)
    .maybeSingle();

  const accountType = (profile?.account_type ?? "fan") as AccountType;
  const membershipTier = (profile?.membership_tier ?? "free") as MembershipTier;
  const userEmail = profile?.email ?? user.email ?? "";
  const userName = profile?.full_name ?? userEmail;

  // Release this and other buyers' timed-out checkouts (and their promo codes).
  await expireStalePendingOrders(service, { limit: 25 }).catch((error) =>
    console.error("checkout: stale order sweep failed", error),
  );

  // Server-side re-pricing — never trust client totals.
  const pricedTotals = await calculateLineItemsServer(cart, {
    accountType,
    membershipTier,
    juegoTodoMember: await userHasActiveProMembership(user.id),
    promoCode,
    userId: user.id,
  });

  if ("promoError" in pricedTotals && pricedTotals.promoError) {
    return NextResponse.json({ error: pricedTotals.promoError }, { status: 400 });
  }

  if (pricedTotals.items.length === 0) {
    return NextResponse.json({ error: "Cart items are no longer available." }, { status: 400 });
  }

  const totals = applyFulfillment(pricedTotals, fulfillment);
  if (totals.total < PAYMONGO_MINIMUM_PHP) {
    return NextResponse.json(
      {
        error: `Online payments must be at least ₱${PAYMONGO_MINIMUM_PHP}. Choose Cash on Pickup, or add another item.`,
      },
      { status: 400 },
    );
  }
  const shipsSomething = needsShippingAddress(totals.physicalItemCount, fulfillment);
  if (shipsSomething && (!body.address?.line1 || !body.address.fullName)) {
    return NextResponse.json({ error: "Shipping address is required." }, { status: 400 });
  }
  const address: ShippingAddress =
    shipsSomething && body.address
      ? body.address
      : nonShippingAddress(
          { fullName: body.address?.fullName || userName, phone: body.address?.phone || profile?.phone },
          fulfillment,
        );

  const orderId = randomUUID();
  const orderNumber = generateOrderNumber("JT-ORD");
  const now = new Date().toISOString();
  const siteUrl = getSiteUrl();

  // Build PayMongo line items (amounts in centavos). When a promo discount is
  // applied we consolidate into one line so totals always match exactly.
  const lineItems: PayMongoLineItem[] =
    totals.promoDiscount > 0
      ? [
          {
            name: `Juego Todo Order ${orderNumber}`,
            amount: totals.total * 100,
            currency: "PHP",
            quantity: 1,
            description: `${totals.itemCount} item(s) incl. shipping, VAT, and promo discount`,
          },
        ]
      : [
          ...totals.items.map((item) => ({
            name: item.name.slice(0, 250),
            amount: item.unitPrice * 100,
            currency: "PHP" as const,
            quantity: item.quantity,
          })),
          ...(totals.shipping > 0
            ? [{ name: "Shipping", amount: totals.shipping * 100, currency: "PHP" as const, quantity: 1 }]
            : []),
          ...(totals.tax > 0
            ? [{ name: "VAT (12%)", amount: totals.tax * 100, currency: "PHP" as const, quantity: 1 }]
            : []),
        ];

  const payment: OrderPayment = {
    method: paymentMethod,
    status: "pending",
    referenceNumber: generatePaymentReference(paymentMethod),
    amount: totals.total,
    createdAt: now,
    provider: "paymongo",
  };

  // 1) Persist the pending order BEFORE creating the PayMongo session so a paid
  //    session can never exist without an order for the webhook to resolve.
  const { error: insertError } = await service.from("orders").insert({
    id: orderId,
    order_number: orderNumber,
    user_id: user.id,
    user_email: userEmail,
    user_name: userName,
    items: totals.items.map((item) => ({
      productSlug: item.productSlug,
      name: item.name,
      category: item.category,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
    })),
    subtotal: totals.subtotal,
    discount: totals.promoDiscount,
    promo_code: totals.promoCode ?? null,
    shipping: totals.shipping,
    tax: totals.tax,
    total: totals.total,
    status: "pending",
    payment,
    shipping_address: address,
  });

  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  // 2) Redeem single-use promo codes before payment so a code cannot be reused.
  if (totals.promoCode) {
    try {
      const redeemed = await redeemPromoCodeServer(totals.promoCode, user.id, orderId);
      if (!redeemed && /^JT10-/.test(totals.promoCode)) {
        await service.from("orders").delete().eq("id", orderId);
        return NextResponse.json({ error: "Promo code already used." }, { status: 400 });
      }
    } catch {
      await service.from("orders").delete().eq("id", orderId);
      return NextResponse.json({ error: "Unable to apply promo code. Please try again." }, { status: 500 });
    }
  }

  // 3) Create the PayMongo session; if that fails, cancel the order we just made.
  //    Offer every method (chosen one first) so a failed GCash attempt can switch
  //    to Maya or card; fall back to just the chosen one if the account refuses.
  const sessionInput = {
    lineItems,
    successUrl: `${siteUrl}/checkout/confirmation/${orderId}?paid=1`,
    cancelUrl: `${siteUrl}/checkout/confirmation/${orderId}?cancelled=1`,
    referenceNumber: orderNumber,
    description: `Juego Todo order ${orderNumber}`,
    metadata: {
      order_id: orderId,
      order_number: orderNumber,
      user_id: user.id,
    },
    billing: {
      name: userName,
      email: userEmail,
      phone: profile?.phone || address.phone || undefined,
    },
  };
  let session;
  try {
    try {
      session = await createPayMongoCheckoutSession({
        ...sessionInput,
        paymentMethodTypes: payMongoMethodsFor(paymentMethod),
      });
    } catch (firstError) {
      console.error("checkout: full method list refused, retrying with chosen method", firstError);
      session = await createPayMongoCheckoutSession({
        ...sessionInput,
        paymentMethodTypes: payMongoMethodOnly(paymentMethod),
      });
    }
  } catch (error) {
    await service
      .from("orders")
      .update({ status: "cancelled", payment: { ...payment, status: "rejected" } })
      .eq("id", orderId);
    if (totals.promoCode) {
      await service
        .from("promo_codes")
        .update({ redeemed: false, redeemed_at: null, order_id: null })
        .eq("order_id", orderId);
    }
    const message = error instanceof Error ? error.message : "Unable to start PayMongo checkout.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const { error: updateError } = await service
    .from("orders")
    .update({
      payment: {
        ...payment,
        paymongoCheckoutSessionId: session.id,
        paymongoPaymentIntentId: session.paymentIntentId,
        checkoutUrl: session.checkoutUrl,
      },
    })
    .eq("id", orderId);
  if (updateError) {
    // The webhook resolves the order by metadata.order_id, so payment still works.
    console.error("checkout: failed to store PayMongo session on order", orderId, updateError.message);
  }

  await service.from("notifications").insert({
    user_id: user.id,
    title: "Order Placed",
    body: `Order ${orderNumber} created — complete payment via PayMongo to confirm.`,
  });

  return NextResponse.json({
    configured: true,
    orderId,
    orderNumber,
    checkoutUrl: session.checkoutUrl,
  });
}
