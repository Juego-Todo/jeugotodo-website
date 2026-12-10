/**
 * Pure checkout helpers shared by the checkout page and the checkout API routes.
 * No path-alias imports so they can be unit tested with node --test.
 */

export type Fulfillment = "ship" | "pickup";

/** Methods handled by PayMongo hosted checkout. */
export type OnlinePaymentMethod = "gcash" | "maya" | "credit_card" | "bank_transfer" | "qrph";

type PayMongoMethodType = "gcash" | "paymaya" | "card" | "dob" | "qrph";

const PAYMONGO_TYPE_BY_METHOD: Record<OnlinePaymentMethod, PayMongoMethodType> = {
  gcash: "gcash",
  maya: "paymaya",
  credit_card: "card",
  bank_transfer: "dob",
  qrph: "qrph",
};

/** Methods offered on PayMongo's page next to the one the buyer picked. */
const ALWAYS_OFFERED: PayMongoMethodType[] = ["gcash", "paymaya", "card", "qrph"];

export function isOnlinePaymentMethod(method: string | undefined): method is OnlinePaymentMethod {
  return Boolean(method && method in PAYMONGO_TYPE_BY_METHOD);
}

/**
 * Every method PayMongo should show, the chosen one first, so a buyer whose
 * GCash attempt fails can switch to Maya or card without starting over.
 */
export function payMongoMethodsFor(method: OnlinePaymentMethod): PayMongoMethodType[] {
  const chosen = PAYMONGO_TYPE_BY_METHOD[method];
  return [chosen, ...ALWAYS_OFFERED.filter((type) => type !== chosen)];
}

/** Only the chosen method: the fallback when the account rejects the full list. */
export function payMongoMethodOnly(method: OnlinePaymentMethod): PayMongoMethodType[] {
  return [PAYMONGO_TYPE_BY_METHOD[method]];
}

/** Cash on pickup is always collected at pickup; otherwise the buyer's choice wins. */
export function resolveFulfillment(requested: unknown, paymentMethod: string | undefined): Fulfillment {
  if (paymentMethod === "cash_pickup") return "pickup";
  return requested === "pickup" ? "pickup" : "ship";
}

/** A shipping address is needed only when something physical is being shipped. */
export function needsShippingAddress(physicalItemCount: number, fulfillment: Fulfillment): boolean {
  return physicalItemCount > 0 && fulfillment === "ship";
}

type TotalsLike = { shipping: number; total: number };

/** Pickup orders pay no shipping. */
export function applyFulfillment<T extends TotalsLike>(totals: T, fulfillment: Fulfillment): T {
  if (fulfillment !== "pickup" || totals.shipping === 0) return totals;
  return { ...totals, shipping: 0, total: totals.total - totals.shipping };
}

type AddressLike = {
  id: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
};

export const PICKUP_ADDRESS_LINE = "Pick up at the Juego Todo office or event";
export const DIGITAL_ADDRESS_LINE = "Digital delivery — nothing to ship";

/** Stand-in address stored on orders that don't ship (pickup or digital only). */
export function nonShippingAddress(
  contact: { fullName?: string | null; phone?: string | null },
  fulfillment: Fulfillment,
): AddressLike {
  return {
    id: fulfillment === "pickup" ? "pickup" : "digital",
    fullName: contact.fullName?.trim() || "Juego Todo customer",
    phone: contact.phone?.trim() || "",
    line1: fulfillment === "pickup" ? PICKUP_ADDRESS_LINE : DIGITAL_ADDRESS_LINE,
    line2: "",
    city: "",
    province: "",
    postalCode: "",
    country: "Philippines",
    isDefault: false,
  };
}

/** Unpaid online orders are released after this long. */
export const PENDING_ORDER_TTL_MS = 60 * 60 * 1000;

export type PendingOrderLike = {
  status: string;
  created_at: string;
  payment: { status?: string; provider?: string } | null;
};

/** An online (PayMongo) order that was never paid and is older than the TTL. */
export function isStalePendingOrder(order: PendingOrderLike, now: Date = new Date()): boolean {
  if (order.status !== "pending") return false;
  if (order.payment?.provider !== "paymongo") return false;
  if (order.payment.status !== "pending") return false;
  const created = Date.parse(order.created_at);
  if (Number.isNaN(created)) return false;
  return now.getTime() - created > PENDING_ORDER_TTL_MS;
}
