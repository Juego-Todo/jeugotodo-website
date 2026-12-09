import assert from "node:assert/strict";
import test from "node:test";
import { validateCartInput } from "../lib/commerce/cart-validation.ts";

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
