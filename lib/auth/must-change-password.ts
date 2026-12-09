type MetadataUser = {
  app_metadata?: Record<string, unknown> | null;
  user_metadata?: Record<string, unknown> | null;
};

/**
 * The flag lives in app_metadata (only the service role can write it).
 * Older accounts only have it in user_metadata, so fall back to that when
 * app_metadata does not carry the flag yet.
 */
export function readMustChangePassword(user: MetadataUser | null | undefined): boolean {
  const appValue = user?.app_metadata?.must_change_password;
  if (typeof appValue === "boolean") {
    return appValue;
  }
  return Boolean(user?.user_metadata?.must_change_password);
}
