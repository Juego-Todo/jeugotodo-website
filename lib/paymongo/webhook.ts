/**
 * Pure helpers for PayMongo webhook handling (no path-alias imports so they can be unit tested).
 */

export type PayMongoPaymentResource = {
  id?: string;
  attributes?: {
    amount?: number | null;
    currency?: string | null;
    payments?: { id?: string; attributes?: { amount?: number | null; currency?: string | null } }[] | null;
  };
};

/** Webhook signatures older than this (or too far in the future) are rejected. */
export const WEBHOOK_MAX_AGE_SECONDS = 24 * 60 * 60;
const WEBHOOK_MAX_FUTURE_SKEW_SECONDS = 5 * 60;

export function isWebhookTimestampFresh(
  signatureHeader: string | null,
  nowMs: number = Date.now(),
): boolean {
  if (!signatureHeader) return false;
  for (const segment of signatureHeader.split(",")) {
    const [key, value] = segment.split("=").map((entry) => entry.trim());
    if (key === "t" && value) {
      const seconds = Number(value);
      if (!Number.isFinite(seconds)) return false;
      const ageSeconds = nowMs / 1000 - seconds;
      return ageSeconds <= WEBHOOK_MAX_AGE_SECONDS && ageSeconds >= -WEBHOOK_MAX_FUTURE_SKEW_SECONDS;
    }
  }
  return false;
}

/** Amount (centavos) and currency actually paid, when the event carries them. */
export function extractPaidAmount(
  eventType: string,
  resource: PayMongoPaymentResource | undefined,
): { amountCentavos: number; currency: string } | null {
  const source =
    eventType === "payment.paid" ? resource?.attributes : resource?.attributes?.payments?.[0]?.attributes;
  const amount = source?.amount;
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  return { amountCentavos: amount, currency: (source?.currency ?? "PHP").toUpperCase() };
}

/** True when the paid amount equals the order total (in whole pesos). */
export function paidAmountMatchesOrder(
  paid: { amountCentavos: number; currency: string },
  orderTotalPesos: number,
): boolean {
  return paid.currency === "PHP" && paid.amountCentavos === Math.round(orderTotalPesos * 100);
}
