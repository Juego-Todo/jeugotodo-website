import assert from "node:assert/strict";
import test from "node:test";
import {
  extractFailureReason,
  extractPaidAmount,
  isWebhookTimestampFresh,
  paidAmountMatchesOrder,
} from "../lib/paymongo/webhook.ts";

const NOW = 1_800_000_000_000;
const ts = (offsetSeconds: number) => `t=${NOW / 1000 + offsetSeconds},te=abc,li=def`;

test("fresh webhook timestamp is accepted", () => {
  assert.equal(isWebhookTimestampFresh(ts(-60), NOW), true);
});

test("replayed (old) webhook timestamp is rejected", () => {
  assert.equal(isWebhookTimestampFresh(ts(-3 * 24 * 3600), NOW), false);
});

test("far-future webhook timestamp is rejected", () => {
  assert.equal(isWebhookTimestampFresh(ts(3600), NOW), false);
});

test("missing or malformed signature header is rejected", () => {
  assert.equal(isWebhookTimestampFresh(null, NOW), false);
  assert.equal(isWebhookTimestampFresh("te=abc", NOW), false);
  assert.equal(isWebhookTimestampFresh("t=notanumber", NOW), false);
});

test("paid amount is read from the payment resource", () => {
  assert.deepEqual(extractPaidAmount("payment.paid", { attributes: { amount: 199900, currency: "PHP" } }), {
    amountCentavos: 199900,
    currency: "PHP",
  });
});

test("paid amount is read from the first payment of a checkout session", () => {
  assert.deepEqual(
    extractPaidAmount("checkout_session.payment.paid", {
      attributes: { payments: [{ id: "pay_1", attributes: { amount: 5000, currency: "php" } }] },
    }),
    { amountCentavos: 5000, currency: "PHP" },
  );
});

test("missing amount yields null", () => {
  assert.equal(extractPaidAmount("payment.paid", { attributes: {} }), null);
  assert.equal(extractPaidAmount("checkout_session.payment.paid", undefined), null);
});

test("amount must equal order total in centavos and be PHP", () => {
  assert.equal(paidAmountMatchesOrder({ amountCentavos: 199900, currency: "PHP" }, 1999), true);
  assert.equal(paidAmountMatchesOrder({ amountCentavos: 100, currency: "PHP" }, 1999), false);
  assert.equal(paidAmountMatchesOrder({ amountCentavos: 199900, currency: "USD" }, 1999), false);
  assert.equal(paidAmountMatchesOrder({ amountCentavos: 199950, currency: "PHP" }, 1999.5), true);
});

test("failure reason prefers PayMongo's message and names the method", () => {
  assert.equal(
    extractFailureReason({ failed_message: "Insufficient funds", source: { type: "gcash" } }),
    "Insufficient funds (gcash)",
  );
  assert.equal(extractFailureReason({ failed_code: "card_expired" }), "card expired");
  assert.equal(extractFailureReason(null), "Payment failed");
});
