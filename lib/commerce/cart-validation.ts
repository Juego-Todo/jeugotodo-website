/** Limits for a single checkout request. */
export const MAX_CART_LINES = 100;
export const MAX_LINE_QUANTITY = 999;

/**
 * Validate a cart sent by the browser before pricing it on the server.
 * Returns an error message, or null when the cart is acceptable.
 */
export function validateCartInput(cart: unknown): string | null {
  if (!Array.isArray(cart) || cart.length === 0) {
    return "Cart is empty.";
  }
  if (cart.length > MAX_CART_LINES) {
    return `Cart cannot contain more than ${MAX_CART_LINES} items.`;
  }

  for (const entry of cart) {
    if (!entry || typeof entry !== "object") {
      return "Cart contains an invalid item.";
    }
    const { productSlug, quantity, variantSelections } = entry as Record<string, unknown>;
    if (typeof productSlug !== "string" || !productSlug.trim()) {
      return "Cart contains an invalid item.";
    }
    if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_LINE_QUANTITY) {
      return `Quantity must be a whole number from 1 to ${MAX_LINE_QUANTITY}.`;
    }
    if (variantSelections !== undefined && variantSelections !== null) {
      if (typeof variantSelections !== "object" || Array.isArray(variantSelections)) {
        return "Cart contains invalid product options.";
      }
      for (const value of Object.values(variantSelections as Record<string, unknown>)) {
        if (typeof value !== "string") {
          return "Cart contains invalid product options.";
        }
      }
    }
  }

  return null;
}
