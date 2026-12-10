import { demoAthleteProfiles, type AthleteCredentialProfile } from "@/data/profile-credentials";
import {
  profileRoles,
  type ProfileRoleId,
  type VerificationId,
  verificationLabels,
} from "@/data/profile-roles";
import { isPlatformOwnerEmail } from "@/lib/auth/platform-owners";
import type { UserProfile } from "@/lib/auth/types";
import type { MembershipTier, UserCommerceData } from "@/lib/commerce/types";
import { getEnrichedFighter } from "@/lib/fighters/profile";

export type ProfileIdentity = {
  roles: ProfileRoleId[];
  verifications: VerificationId[];
  memberId: string;
  isFighter: boolean;
  isCoach: boolean;
  isOfficial: boolean;
  athlete?: AthleteCredentialProfile;
  profileCompletion: number;
  recentActivity: { label: string; date: string }[];
};

function slugifyName(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, "-");
}

function buildMemberId(userId: string) {
  const suffix = userId.replace(/-/g, "").slice(0, 5).toUpperCase();
  return `JTGC-26-${suffix.padEnd(5, "0").slice(0, 5)}`;
}

export function resolveProfileRoles(user: UserProfile): ProfileRoleId[] {
  const roles = new Set<ProfileRoleId>(["fan"]);

  switch (user.accountType) {
    case "athlete":
      roles.add("fighter");
      break;
    case "coach":
      roles.add("coach");
      break;
    case "gym_owner":
      roles.add("gym_owner");
      break;
    case "partner":
      roles.add("sponsor");
      break;
    default:
      break;
  }

  // Admin-assigned tags drive specialized identities (not demo email heuristics).
  for (const tag of user.assignedTags ?? []) {
    if (tag === "fighter") roles.add("fighter");
    if (tag === "coach" || tag === "grandmaster") roles.add("coach");
    if (tag === "referee") roles.add("referee");
    if (tag === "judge") roles.add("judge");
    if (tag === "gym_owner") roles.add("gym_owner");
    if (tag === "media") roles.add("media");
    if (tag === "grand_council_member") roles.add("grand_council");
    if (tag === "staff" || tag === "adviser") roles.add("event_official");
  }

  if (user.role === "admin" || isPlatformOwnerEmail(user.email)) {
    roles.add("administrator");
  }

  return [...roles];
}

export function resolveVerifications(roles: ProfileRoleId[]): VerificationId[] {
  const verifications: VerificationId[] = [];
  if (roles.includes("fighter")) verifications.push("verified_athlete");
  if (roles.includes("coach")) verifications.push("verified_coach");
  if (roles.includes("referee")) verifications.push("verified_referee");
  if (roles.includes("gym_owner")) verifications.push("verified_gym");
  if (roles.includes("event_official") || roles.includes("judge")) verifications.push("verified_official");
  return verifications;
}

function mergeAthleteProfile(user: UserProfile, base: AthleteCredentialProfile): AthleteCredentialProfile {
  const slug = slugifyName(user.fullName);
  const linked = getEnrichedFighter(slug);

  if (!linked) {
    return {
      ...base,
      team: user.gym || base.team,
      gym: user.gym || base.gym,
      region: user.city || base.region,
    };
  }

  return {
    ...base,
    slug: linked.slug,
    rank: linked.rank.includes("#") ? linked.rank : base.rank,
    division: linked.division || base.division,
    record: linked.record,
    team: linked.team ?? linked.gym ?? user.gym ?? base.team,
    gym: linked.gym ?? user.gym ?? base.gym,
    region: linked.region ?? user.city ?? base.region,
    country: linked.country ?? base.country,
    winStreak: linked.winStreak ?? base.winStreak,
    fightHistory: linked.fightHistory?.length ? linked.fightHistory : base.fightHistory,
    statistics: linked.statistics ?? base.statistics,
  };
}

const EMPTY_ATHLETE_PROFILE: AthleteCredentialProfile = {
  rank: "Unranked",
  division: "",
  record: "0-0-0",
  wins: 0,
  losses: 0,
  draws: 0,
  koWins: 0,
  submissionWins: 0,
  decisionWins: 0,
  winRate: 0,
  finishRate: 0,
  team: "",
  gym: "",
  region: "",
  country: "Philippines",
  status: "Active",
  matchCount: 0,
  physical: { height: "—", weight: "—", reach: "—", stance: "—", weaponSpecialty: "—", fightStyle: "—" },
  statistics: { knockouts: 0, submissions: 0, decisions: 0, avgFightTime: "—", weaponRoundWins: 0 },
  analytics: { strikingAccuracy: 0, defensiveRate: 0, takedownDefense: 0, averagePoints: 0 },
  fightHistory: [],
  achievements: [],
  bannerTone: "from-red-950/85 via-black/75 to-zinc-950/90",
  winStreak: 0,
};

export function resolveAthleteProfile(user: UserProfile, roles: ProfileRoleId[]): AthleteCredentialProfile | undefined {
  if (!roles.includes("fighter") && user.accountType !== "athlete") {
    return undefined;
  }

  const nameKey = slugifyName(user.fullName);
  // Named demo accounts keep their showcase data; real fighters start from an empty record
  // and get their Latayanology record applied once it loads (see applyMemberFightRecord).
  const base = demoAthleteProfiles[nameKey] ?? EMPTY_ATHLETE_PROFILE;

  return mergeAthleteProfile(user, base);
}

export function calculateProfileCompletion(
  user: UserProfile,
  userData: UserCommerceData,
  athlete?: AthleteCredentialProfile,
): number {
  const checks = [
    Boolean(user.fullName.trim()),
    Boolean(user.username?.trim()),
    Boolean(user.email.trim()),
    Boolean(userData.phone.trim()),
    Boolean(user.city.trim()),
    Boolean(user.gym.trim()),
    Boolean(user.bio.trim()),
    Boolean(userData.country.trim()),
    userData.addresses.length > 0,
    Boolean(athlete),
    (athlete?.fightHistory.length ?? 0) > 0,
  ];

  const completed = checks.filter(Boolean).length;
  return Math.round((completed / checks.length) * 100);
}

export function buildProfileIdentity(user: UserProfile, userData: UserCommerceData): ProfileIdentity {
  const roles = resolveProfileRoles(user);
  const verifications = resolveVerifications(roles);
  const athlete = resolveAthleteProfile(user, roles);

  return {
    roles,
    verifications,
    memberId: buildMemberId(user.id),
    isFighter: roles.includes("fighter"),
    isCoach: roles.includes("coach"),
    isOfficial: roles.some((role) =>
      ["referee", "judge", "event_official", "grand_council", "administrator"].includes(role),
    ),
    athlete,
    profileCompletion: calculateProfileCompletion(user, userData, athlete),
    recentActivity: [
      ...(userData.notifications[0] ? [{ label: userData.notifications[0].title, date: "Recently" }] : []),
      { label: "Joined Juego Todo", date: new Date(user.createdAt).toLocaleDateString() },
    ],
  };
}

export function getRoleMeta(roleId: ProfileRoleId) {
  return profileRoles[roleId];
}

export function getVerificationLabel(id: VerificationId) {
  return verificationLabels[id];
}

export function getJtgcTierLabel(tier: MembershipTier) {
  switch (tier) {
    case "free":
      return "Fan Tier";
    case "pro":
      return "Athlete Tier";
    case "elite":
      return "Professional Tier";
    default:
      return "Fan Tier";
  }
}

export function getPrimaryStatLabel(identity: ProfileIdentity, orderCount: number) {
  if (identity.isFighter && identity.athlete) {
    return { label: "Matches", value: `${identity.athlete.matchCount}` };
  }
  return { label: "Orders", value: `${orderCount}` };
}
