import assert from "node:assert/strict";
import test from "node:test";
import { validateCartInput } from "../lib/commerce/cart-validation.ts";
import {
  applyFulfillment,
  isStalePendingOrder,
  needsShippingAddress,
  payMongoMethodsFor,
  resolveFulfillment,
} from "../lib/commerce/checkout-flow.ts";

test("accepts a normal cart", () => {
  assert.equal(validateCartInput([{ productSlug: "jt-competition-gloves", quantity: 2 }]), null);
  assert.equal(
    validateCartInput([{ productSlug: "jt-competition-jersey", quantity: 1, variantSelections: { size: "M" } }]),
    null,
  );
});

test("rejects empty or non-array carts", () => {
  assert.notEqual(validateCartInput([]), null);
  assert.notEqual(validateCartInput(null), null);
  assert.notEqual(validateCartInput({}), null);
});

test("rejects negative, zero, fractional and huge quantities", () => {
  for (const quantity of [-1, 0, 0.5, 1000, Number.NaN, "2"]) {
    assert.notEqual(validateCartInput([{ productSlug: "x", quantity }]), null, `quantity ${String(quantity)}`);
  }
});

test("rejects a negative line used to offset another line", () => {
  assert.notEqual(
    validateCartInput([
      { productSlug: "expensive", quantity: 1 },
      { productSlug: "cheap", quantity: -1 },
    ]),
    null,
  );
});

test("rejects malformed items and options", () => {
  assert.notEqual(validateCartInput([{ quantity: 1 }]), null);
  assert.notEqual(validateCartInput([{ productSlug: "x", quantity: 1, variantSelections: ["M"] }]), null);
  assert.notEqual(validateCartInput([{ productSlug: "x", quantity: 1, variantSelections: { size: 1 } }]), null);
});

test("PayMongo gets every method with the chosen one first", () => {
  assert.deepEqual(payMongoMethodsFor("maya"), ["paymaya", "gcash", "card", "qrph"]);
  assert.deepEqual(payMongoMethodsFor("bank_transfer"), ["dob", "gcash", "paymaya", "card", "qrph"]);
});

test("cash on pickup always means pickup, and pickup drops shipping", () => {
  assert.equal(resolveFulfillment("ship", "cash_pickup"), "pickup");
  assert.equal(resolveFulfillment("pickup", "gcash"), "pickup");
  assert.equal(resolveFulfillment(undefined, "gcash"), "ship");
  assert.deepEqual(applyFulfillment({ shipping: 200, total: 1600 }, "pickup"), { shipping: 0, total: 1400 });
  assert.deepEqual(applyFulfillment({ shipping: 200, total: 1600 }, "ship"), { shipping: 200, total: 1600 });
});

test("address is needed only when something physical ships", () => {
  assert.equal(needsShippingAddress(2, "ship"), true);
  assert.equal(needsShippingAddress(2, "pickup"), false);
  assert.equal(needsShippingAddress(0, "ship"), false);
});

test("only unpaid PayMongo orders older than an hour are stale", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const old = "2026-12-10T10:30:00Z";
  const fresh = "2026-12-10T11:30:00Z";
  const online = { status: "pending", provider: "paymongo" };
  assert.equal(isStalePendingOrder({ status: "pending", created_at: old, payment: online }, now), true);
  assert.equal(isStalePendingOrder({ status: "pending", created_at: fresh, payment: online }, now), false);
  assert.equal(
    isStalePendingOrder({ status: "pending", created_at: old, payment: { status: "awaiting_verification", provider: "manual" } }, now),
    false,
  );
  assert.equal(
    isStalePendingOrder({ status: "payment_received", created_at: old, payment: { status: "approved", provider: "paymongo" } }, now),
    false,
  );
});
