import type { FighterFightResult } from "@/data/fighter-details";
import type { AthleteCredentialProfile } from "@/data/profile-credentials";

export type MemberFightRecord = {
  slug: string;
  displayName: string;
  gym: string;
  weightClass: string;
  wins: number;
  losses: number;
  draws: number;
  bouts: Array<{
    eventName: string;
    eventDate: string | null;
    opponent: string;
    result: string;
    method: string;
  }>;
};

function toResult(value: string): FighterFightResult["result"] | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === "win") return "Win";
  if (normalized === "loss") return "Loss";
  if (normalized === "draw") return "Draw";
  return null;
}

/**
 * Replace an athlete profile's record with the member's real Latayanology record.
 * Only completed bouts (win/loss/draw) count toward history and streak.
 */
export function applyMemberFightRecord(
  athlete: AthleteCredentialProfile,
  record: MemberFightRecord,
): AthleteCredentialProfile {
  const history: FighterFightResult[] = record.bouts
    .map((bout) => {
      const result = toResult(bout.result);
      if (!result) return null;
      return {
        opponent: bout.opponent || "TBA",
        result,
        method: bout.method,
        event: bout.eventName,
        date: bout.eventDate ?? "",
      } satisfies FighterFightResult;
    })
    .filter((bout): bout is FighterFightResult => Boolean(bout));

  let winStreak = 0;
  for (const bout of history) {
    if (bout.result !== "Win") break;
    winStreak += 1;
  }

  const total = record.wins + record.losses + record.draws;
  const methodCount = (pattern: RegExp) =>
    history.filter((bout) => bout.result === "Win" && pattern.test(bout.method)).length;
  const knockouts = methodCount(/k\.?o|tko|stoppage/i);
  const submissions = methodCount(/sub/i);
  const decisions = methodCount(/dec/i);

  return {
    ...athlete,
    slug: record.slug,
    record: `${record.wins}-${record.losses}-${record.draws}`,
    wins: record.wins,
    losses: record.losses,
    draws: record.draws,
    matchCount: total,
    koWins: knockouts,
    submissionWins: submissions,
    decisionWins: decisions,
    winRate: total ? Math.round((record.wins / total) * 100) : 0,
    finishRate: record.wins ? Math.round(((knockouts + submissions) / record.wins) * 100) : 0,
    division: record.weightClass || athlete.division,
    team: record.gym || athlete.team,
    gym: record.gym || athlete.gym,
    fightHistory: history,
    winStreak,
    upcomingFight: undefined,
    statistics: { ...athlete.statistics, knockouts, submissions, decisions },
  };
}
