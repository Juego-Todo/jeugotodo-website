import { NextResponse } from "next/server";
import { listLinkedFightersForUser } from "@/lib/fight-records/contacts";
import { getPublicFighterBySlug } from "@/lib/fight-records/server";
import { requireAuthenticatedUser } from "@/lib/membership/auth";
import type { MemberFightRecord } from "@/lib/profile/fight-record";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

/** The signed-in member's own Latayanology fight record (null when no record is linked). */
export async function GET(request: Request) {
  const auth = await requireAuthenticatedUser(request);
  if ("response" in auth) return auth.response;

  const service = createSupabaseServiceClient();
  if (!service) {
    return NextResponse.json({ error: "Fight records are unavailable." }, { status: 503 });
  }

  try {
    const [linked] = await listLinkedFightersForUser(service, auth.user.id);
    if (!linked) return NextResponse.json({ record: null });

    const detail = await getPublicFighterBySlug(linked.slug);
    const record: MemberFightRecord = {
      slug: linked.slug,
      displayName: linked.displayName,
      gym: linked.gym,
      weightClass: linked.weightClass,
      wins: detail?.fighter.wins ?? linked.wins,
      losses: detail?.fighter.losses ?? linked.losses,
      draws: detail?.fighter.draws ?? linked.draws,
      bouts: (detail?.history ?? []).map((bout) => ({
        eventName: bout.eventName,
        eventDate: bout.eventDate,
        opponent: bout.opponent?.displayName ?? "",
        result: bout.result,
        method: [bout.method, bout.round ? `R${bout.round}` : ""].filter(Boolean).join(" "),
      })),
    };
    return NextResponse.json({ record });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to load your fight record." },
      { status: 500 },
    );
  }
}
