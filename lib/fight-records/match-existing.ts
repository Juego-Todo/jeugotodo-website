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
  options: { allowNameOnly?: boolean; fuzzyTokens?: boolean } = {},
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
  if (byName && byName.length > 1) return null;
  if (!options.fuzzyTokens) return null;

  // Spreadsheets write the same person as "First Middle Last", "Last First
  // Middle" or with the middle name dropped. Match when one name's tokens are
  // contained in the other's, and only when exactly one fighter qualifies.
  const tokens = nameTokens(normalizedName);
  if (tokens.length < 2) return null;
  const anchor = [...tokens].sort((a, b) => b.length - a.length)[0];
  const { data: candidates } = await client
    .from("fighters")
    .select("id, slug, normalized_name")
    .ilike("normalized_name", `%${anchor}%`)
    .limit(50);
  const matches = (candidates ?? []).filter((candidate) => {
    const other = nameTokens(String(candidate.normalized_name ?? ""));
    if (other.length < 2) return false;
    const [small, large] = tokens.length <= other.length ? [tokens, other] : [other, tokens];
    return small.every((token) => large.includes(token));
  });
  if (matches.length === 1) return { id: matches[0].id as string, slug: matches[0].slug as string };
  return null;
}

const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv"]);

export function nameTokens(normalizedName: string): string[] {
  return normalizedName
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1 && !NAME_SUFFIXES.has(token));
}
