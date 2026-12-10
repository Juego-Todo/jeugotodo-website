import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Private fighter contact emails (table public.fighter_contacts).
 * Service-role / admin only: the fighters table is publicly readable, so
 * emails from the registration form must never be stored there.
 */

// The generated Database type does not know this table yet; keep the client loose here.
type AnyClient = SupabaseClient<any>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeContactEmail(email: string) {
  const value = email.trim().toLowerCase();
  return EMAIL_PATTERN.test(value) ? value : "";
}

/**
 * Save a fighter's contact email. Imports never overwrite an email an admin
 * typed in by hand (source "admin"); admin edits always win.
 */
export async function upsertFighterContactEmail(
  client: SupabaseClient,
  fighterId: string,
  email: string,
  source: string,
) {
  const normalized = normalizeContactEmail(email);
  if (!normalized) return false;
  const db = client as AnyClient;

  if (source !== "admin") {
    const { data: existing } = await db
      .from("fighter_contacts")
      .select("source")
      .eq("fighter_id", fighterId)
      .maybeSingle();
    if (existing?.source === "admin") return false;
  }

  const { error } = await db.from("fighter_contacts").upsert(
    { fighter_id: fighterId, email: normalized, source, updated_at: new Date().toISOString() },
    { onConflict: "fighter_id" },
  );
  if (error) throw new Error(`Unable to save fighter email: ${error.message}`);
  return true;
}

export type FighterRosterRow = {
  id: string;
  slug: string;
  displayName: string;
  nickname: string;
  gym: string;
  claimStatus: string;
  isMinor: boolean;
  claimedByUser: boolean;
  email: string;
  emailSource: string;
  inviteStatus: "not_invited" | "invited" | "expired" | "accepted" | "claimed";
  lastInvitedAt: string | null;
  lastInvitedEmail: string;
  userId: string | null;
  createdAt: string;
};

export async function listFighterRoster(client: SupabaseClient, q = ""): Promise<FighterRosterRow[]> {
  const db = client as AnyClient;
  let query = db
    .from("fighters_public")
    .select("id, slug, display_name, nickname, gym, claim_status, is_minor, user_id, created_at")
    .order("display_name", { ascending: true })
    .limit(1000);
  const term = q.trim().replace(/[%,()]/g, " ");
  if (term) {
    query = query.or(`display_name.ilike.%${term}%,nickname.ilike.%${term}%,gym.ilike.%${term}%`);
  }
  const { data: fighters, error } = await query;
  if (error) throw new Error(error.message);
  const rows = (fighters ?? []) as Array<{
    id: string;
    slug: string;
    display_name: string;
    nickname: string | null;
    gym: string | null;
    claim_status: string | null;
    is_minor: boolean | null;
    user_id: string | null;
    created_at: string | null;
  }>;
  if (rows.length === 0) return [];

  const ids = rows.map((row) => row.id);
  const [{ data: contacts, error: contactsError }, { data: invites, error: invitesError }] = await Promise.all([
    db.from("fighter_contacts").select("fighter_id, email, source").in("fighter_id", ids),
    db
      .from("fighter_claim_invites")
      .select("fighter_id, invited_email, created_at, expires_at, used_at")
      .in("fighter_id", ids)
      .order("created_at", { ascending: false }),
  ]);
  if (contactsError) throw new Error(contactsError.message);
  if (invitesError) throw new Error(invitesError.message);

  const contactByFighter = new Map<string, { email: string; source: string }>();
  for (const contact of (contacts ?? []) as Array<{ fighter_id: string; email: string; source: string | null }>) {
    contactByFighter.set(contact.fighter_id, { email: contact.email, source: contact.source ?? "" });
  }
  const latestInvite = new Map<
    string,
    { invited_email: string; created_at: string; expires_at: string; used_at: string | null }
  >();
  for (const invite of (invites ?? []) as Array<{
    fighter_id: string;
    invited_email: string;
    created_at: string;
    expires_at: string;
    used_at: string | null;
  }>) {
    if (!latestInvite.has(invite.fighter_id)) latestInvite.set(invite.fighter_id, invite);
  }

  const now = Date.now();
  return rows.map((row) => {
    const contact = contactByFighter.get(row.id);
    const invite = latestInvite.get(row.id);
    const claimed = Boolean(row.user_id) || row.claim_status === "claimed";
    let inviteStatus: FighterRosterRow["inviteStatus"] = "not_invited";
    if (claimed) inviteStatus = "claimed";
    else if (invite?.used_at) inviteStatus = "accepted";
    else if (invite && new Date(invite.expires_at).getTime() < now) inviteStatus = "expired";
    else if (invite) inviteStatus = "invited";

    return {
      id: row.id,
      slug: row.slug,
      displayName: row.display_name,
      nickname: row.nickname ?? "",
      gym: row.gym ?? "",
      claimStatus: row.claim_status ?? "unclaimed",
      isMinor: Boolean(row.is_minor),
      claimedByUser: Boolean(row.user_id),
      email: contact?.email ?? "",
      emailSource: contact?.source ?? "",
      inviteStatus,
      lastInvitedAt: invite?.created_at ?? null,
      lastInvitedEmail: invite?.invited_email ?? "",
      userId: row.user_id ?? null,
      createdAt: row.created_at ?? "",
    };
  });
}

export type LinkedFighterSummary = {
  id: string;
  slug: string;
  displayName: string;
  nickname: string;
  gym: string;
  weightClass: string;
  wins: number;
  losses: number;
  draws: number;
  bouts: number;
};

/** The fighter record(s) linked to a login, with a W-L-D tally, for admin views. */
export async function listLinkedFightersForUser(
  client: SupabaseClient,
  userId: string,
): Promise<LinkedFighterSummary[]> {
  const db = client as AnyClient;
  const { data: fighters, error } = await db
    .from("fighters")
    .select("id, slug, display_name, nickname, gym, weight_class")
    .eq("user_id", userId);
  if (error) throw new Error(error.message);
  const rows = (fighters ?? []) as Array<{
    id: string;
    slug: string;
    display_name: string;
    nickname: string | null;
    gym: string | null;
    weight_class: string | null;
  }>;
  if (rows.length === 0) return [];

  const { data: parts, error: partsError } = await db
    .from("bout_participants")
    .select("fighter_id, result")
    .in(
      "fighter_id",
      rows.map((row) => row.id),
    );
  if (partsError) throw new Error(partsError.message);

  return rows.map((row) => {
    const mine = ((parts ?? []) as Array<{ fighter_id: string; result: string | null }>).filter(
      (part) => part.fighter_id === row.id,
    );
    const count = (value: string) => mine.filter((part) => (part.result ?? "").toLowerCase() === value).length;
    return {
      id: row.id,
      slug: row.slug,
      displayName: row.display_name,
      nickname: row.nickname ?? "",
      gym: row.gym ?? "",
      weightClass: row.weight_class ?? "",
      wins: count("win"),
      losses: count("loss"),
      draws: count("draw"),
      bouts: mine.length,
    };
  });
}
