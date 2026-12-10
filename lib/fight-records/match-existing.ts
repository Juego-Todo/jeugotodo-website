import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Find a fighter already in the database for an imported row.
 *
 * Exact match on normalized name + gym first. Registration forms and fight
 * cards often spell the gym differently, so when that misses we fall back to
 * the normalized name alone, but only when exactly one fighter has it, so
 * two different people who share a name are never merged.
 */
export async function findExistingFighter(
  client: SupabaseClient,
  normalizedName: string,
  gym: string,
  options: { allowNameOnly?: boolean } = {},
): Promise<{ id: string; slug: string } | null> {
  if (!normalizedName) return null;

  const { data: exact } = await client
    .from("fighters")
    .select("id, slug")
    .eq("normalized_name", normalizedName)
    .eq("gym", gym)
    .limit(1)
    .maybeSingle();
  if (exact) return exact as { id: string; slug: string };
  if (options.allowNameOnly === false) return null;

  const { data: byName } = await client
    .from("fighters")
    .select("id, slug")
    .eq("normalized_name", normalizedName)
    .limit(2);
  if (byName && byName.length === 1) return byName[0] as { id: string; slug: string };
  return null;
}
