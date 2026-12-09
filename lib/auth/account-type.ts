import type { AccountType } from "@/lib/auth/types";

export const ACCOUNT_TYPES: readonly AccountType[] = ["fan", "athlete", "coach", "gym_owner", "partner"];

export function isAccountType(value: unknown): value is AccountType {
  return typeof value === "string" && (ACCOUNT_TYPES as readonly string[]).includes(value);
}
