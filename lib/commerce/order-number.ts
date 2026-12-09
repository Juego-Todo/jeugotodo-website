import { randomBytes } from "crypto";

/** Unique-enough order number: millisecond timestamp plus 4 random hex chars. */
export function generateOrderNumber(prefix: "JT-ORD" | "JT-PRO"): string {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${randomBytes(2).toString("hex").toUpperCase()}`;
}
