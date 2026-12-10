import { randomUUID } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { validateCartInput } from "@/lib/commerce/cart-validation";
import type { AccountType } from "@/lib/auth/types";
import { mapOrder } from "@/lib/commerce/supabase";
import { generateOrderNumber } from "@/lib/commerce/order-number";
import { generatePaymentReference } from "@/lib/commerce/pricing";
import { calculateLineItemsServer } from "@/lib/commerce/pricing-server";
import { userHasActiveProMembership } from "@/lib/pro/entitlement";
import type {
  CartItem,
  MembershipTier,
  OrderPayment,
  PaymentMethod,
  ShippingAddress,
} from "@/lib/commerce/types";
import {
  applyFulfillment,
  needsShippingAddress,
  nonShippingAddress,
  resolveFulfillment,
} from "@/lib/commerce/checkout-flow";
import { redeemPromoCodeServer } from "@/lib/platform/promo-server";
import { requireAuthenticatedUser } from "@/lib/membership/auth";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type { OrderRow } from "@/lib/supabase/types";

const MANUAL_METHODS: PaymentMethod[] = ["gcash", "maya", "credit_card", "bank_transfer", "qrph", "cash_pickup"];

type ManualCheckoutBody = {
  cart?: CartItem[];
  address?: ShippingAddress;
  paymentMethod?: PaymentMethod;
  promoCode?: string;
  fulfillment?: "ship" | "pickup";
};

/**
 * Manually verified orders (cash pickup, or online methods when PayMongo is off).
 * Prices are always recomputed on the server and the order is written with the
 * service role — clients have no INSERT access to public.orders.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuthenticatedUser(request);
  if ("response" in auth) {
    return auth.response;
  }

  const service = createSupabaseServiceClient();
  if (!service) {
    return NextResponse.json({ error: "Server order processing is unavailable." }, { status: 503 });
  }

  let body: ManualCheckoutBody;
  try {
    body = (await request.json()) as ManualCheckoutBody;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const { cart, paymentMethod, promoCode } = body;
  const fulfillment = resolveFulfillment(body.fulfillment, paymentMethod);
  const cartError = validateCartInput(cart);
  if (cartError || !Array.isArray(cart)) {
    return NextResponse.json({ error: cartError ?? "Cart is empty." }, { status: 400 });
  }
  if (!paymentMethod || !MANUAL_METHODS.includes(paymentMethod)) {
    return NextResponse.json({ error: "Unsupported payment method." }, { status: 400 });
  }

  const { data: profile } = await auth.supabase
    .from("profiles")
    .select("full_name, email, account_type, membership_tier, phone")
    .eq("id", auth.user.id)
    .maybeSingle();

  const accountType = (profile?.account_type ?? "fan") as AccountType;
  const membershipTier = (profile?.membership_tier ?? "free") as MembershipTier;
  const userEmail = profile?.email ?? auth.user.email ?? "";
  const userName = profile?.full_name ?? userEmail;

  const pricedTotals = await calculateLineItemsServer(cart, {
    accountType,
    membershipTier,
    juegoTodoMember: await userHasActiveProMembership(auth.user.id),
    promoCode,
    userId: auth.user.id,
  });

  if ("promoError" in pricedTotals && pricedTotals.promoError) {
    return NextResponse.json({ error: pricedTotals.promoError }, { status: 400 });
  }
  if (pricedTotals.items.length === 0) {
    return NextResponse.json({ error: "Cart items are no longer available." }, { status: 400 });
  }

  const totals = applyFulfillment(pricedTotals, fulfillment);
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
  const payment: OrderPayment = {
    method: paymentMethod,
    status: "awaiting_verification",
    referenceNumber: generatePaymentReference(paymentMethod),
    amount: totals.total,
    createdAt: now,
    provider: "manual",
  };

  const { data, error } = await service
    .from("orders")
    .insert({
      id: orderId,
      order_number: orderNumber,
      user_id: auth.user.id,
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
    })
    .select("*")
    .single();

  if (error || !data) {
    return NextResponse.json({ error: error?.message ?? "Unable to place order." }, { status: 500 });
  }

  if (totals.promoCode) {
    try {
      const redeemed = await redeemPromoCodeServer(totals.promoCode, auth.user.id, orderId);
      if (!redeemed && /^JT10-/.test(totals.promoCode)) {
        await service.from("orders").delete().eq("id", orderId);
        return NextResponse.json({ error: "Promo code already used." }, { status: 400 });
      }
    } catch {
      await service.from("orders").delete().eq("id", orderId);
      return NextResponse.json({ error: "Unable to apply promo code. Please try again." }, { status: 500 });
    }
  }

  await service.from("notifications").insert({
    user_id: auth.user.id,
    title: "Order Placed",
    body: `Order ${payment.referenceNumber} is awaiting payment verification.`,
  });

  return NextResponse.json({ order: mapOrder(data as OrderRow) });
}
