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

type FailedPaymentAttributes = {
  failed_message?: string | null;
  failed_code?: string | null;
  last_payment_error?: { failed_message?: string | null; failed_code?: string | null; message?: string | null } | null;
  source?: { type?: string | null } | null;
};

/** Human-readable reason for a `payment.failed` event, kept short for staff screens. */
export function extractFailureReason(attributes: FailedPaymentAttributes | null | undefined): string {
  const message =
    attributes?.failed_message ??
    attributes?.last_payment_error?.failed_message ??
    attributes?.last_payment_error?.message ??
    null;
  const code = attributes?.failed_code ?? attributes?.last_payment_error?.failed_code ?? null;
  const method = attributes?.source?.type ? ` (${attributes.source.type})` : "";
  const text = (message?.trim() || (code ? code.replace(/_/g, " ") : "") || "Payment failed").slice(0, 200);
  return `${text}${method}`;
}
