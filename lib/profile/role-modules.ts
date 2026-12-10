import type { LicenseApplication } from "@/data/license-applications";
import type { ProfileSectionId } from "@/components/profile/ProfileSidebarNav";
import type { UserTypeTagId } from "@/data/user-type-tags";
import { getJtgcTierLabel } from "@/lib/profile/identity";
import type { ProfileIdentity } from "@/lib/profile/identity";
import type { UserProfile } from "@/lib/auth/types";
import type { UserCommerceData } from "@/lib/commerce/types";
import type { MemberOfficialRecord, MemberRecordStatus, MemberStatistic } from "@/lib/profile/member-record";

export type ProfileRoleKind =
  | "admin"
  | "community"
  | "fighter"
  | "coach"
  | "grandmaster"
  | "referee"
  | "judge"
  | "club_owner"
  | "grand_council"
  | "adviser"
  | "staff";

export type RoleStatItem = {
  label: string;
  value: string;
  tone?: "verified" | "pending" | "locked" | "neutral" | "accent";
};

export type RoleQuickLink = {
  label: string;
  href?: string;
  section?: ProfileSectionId;
};

export type CareerSnapshotItem = {
  icon: string;
  label: string;
  value: string;
  detail?: string;
};

export type ProfileRoleModule = {
  kind: ProfileRoleKind;
  bannerClass: string;
  accentClass: string;
  roleTitle: string;
  displayName: string;
  subtitle: string;
  memberId: string;
  statusBadge: string;
  statusTone: MemberRecordStatus;
  stats: RoleStatItem[];
  secondaryStats: RoleStatItem[];
  quickLinks: RoleQuickLink[];
  careerSnapshot: CareerSnapshotItem[];
  progressLabel?: string;
  progressValue?: number;
  progressMeta?: string;
  statistics: MemberStatistic[];
};

export const profileRolePreviewOptions: { kind: ProfileRoleKind; label: string }[] = [
  { kind: "community", label: "Community Member" },
  { kind: "fighter", label: "Fighter" },
  { kind: "coach", label: "Coach" },
  { kind: "grand_council", label: "Grand Council" },
  { kind: "grandmaster", label: "Grand Master" },
  { kind: "referee", label: "Referee" },
  { kind: "judge", label: "Judge" },
  { kind: "club_owner", label: "Club Owner" },
  { kind: "adviser", label: "Adviser" },
  { kind: "staff", label: "Staff" },
  { kind: "admin", label: "Administrator" },
];

export function getProfileRolePreviewLabel(kind: ProfileRoleKind) {
  return profileRolePreviewOptions.find((option) => option.kind === kind)?.label ?? kind;
}

export function isProfileRoleKind(value: string): value is ProfileRoleKind {
  return profileRolePreviewOptions.some((option) => option.kind === value);
}

const rolePriority: { kind: ProfileRoleKind; tag: UserTypeTagId | "admin" }[] = [
  { kind: "admin", tag: "admin" },
  { kind: "grandmaster", tag: "grandmaster" },
  { kind: "grand_council", tag: "grand_council_member" },
  { kind: "club_owner", tag: "gym_owner" },
  { kind: "fighter", tag: "fighter" },
  { kind: "coach", tag: "coach" },
  { kind: "referee", tag: "referee" },
  { kind: "judge", tag: "judge" },
  { kind: "adviser", tag: "adviser" },
  { kind: "staff", tag: "staff" },
];

function resolvePrimaryRole(tagIds: UserTypeTagId[], isAdmin: boolean): ProfileRoleKind {
  if (isAdmin) {
    return "admin";
  }

  for (const entry of rolePriority) {
    if (entry.tag !== "admin" && tagIds.includes(entry.tag)) {
      return entry.kind;
    }
  }

  return "community";
}

function licenseAnswers(application: LicenseApplication | null) {
  return application?.backgroundAnswers ?? {};
}

function medicalStatus(application: LicenseApplication | null) {
  return application?.uploads?.medicalCertificate?.trim() ? "Valid" : "Pending";
}

export function buildProfileRoleModule(input: {
  user: UserProfile;
  userData: UserCommerceData;
  identity: ProfileIdentity;
  tagIds: UserTypeTagId[];
  officialRecord: MemberOfficialRecord;
  licenseApplication: LicenseApplication | null;
  isAdmin: boolean;
  ordersCount: number;
  pendingLicenseCount?: number;
  memberCountEstimate?: number;
  overrideKind?: ProfileRoleKind;
}): ProfileRoleModule {
  const {
    user,
    userData,
    identity,
    tagIds,
    officialRecord,
    licenseApplication,
    isAdmin,
    ordersCount,
    pendingLicenseCount = 0,
    memberCountEstimate = 0,
    overrideKind,
  } = input;

  const kind = overrideKind ?? resolvePrimaryRole(tagIds, isAdmin);
  const answers = licenseAnswers(licenseApplication);
  const athlete = identity.athlete;
  const club = officialRecord.club !== "—" ? officialRecord.club : "Unaffiliated";
  const region = officialRecord.region !== "—" ? officialRecord.region : "Philippines";
  const base = {
    kind,
    memberId: officialRecord.memberId,
    displayName: user.fullName,
    statusBadge: officialRecord.statusLabel === "Verified" ? "Verified Member" : officialRecord.statusLabel,
    statusTone: officialRecord.statusTone,
  };

  switch (kind) {
    case "admin":
      return {
        ...base,
        bannerClass: "from-amber-950/90 via-zinc-950/95 to-black",
        accentClass: "text-amber-200",
        roleTitle: "System Administrator",
        subtitle: "JTGC Internal",
        stats: [
          { label: "Pending Licenses", value: `${pendingLicenseCount}` },
          { label: "Orders", value: `${ordersCount}` },
          { label: "Members", value: memberCountEstimate.toLocaleString() },
        ],
        secondaryStats: [],
        quickLinks: [
          { label: "License Queue", href: "/profile?tab=licenses" },
          { label: "Shop Manager", href: "/profile?tab=shop" },
          { label: "Member Directory", href: "/profile?tab=members" },
          { label: "Settings", section: "settings" },
        ],
        careerSnapshot: [
          { icon: "📋", label: "License Queue", value: `${pendingLicenseCount} Pending` },
          { icon: "🛒", label: "Store Activity", value: `${ordersCount} Orders` },
          { icon: "👥", label: "Directory", value: `${memberCountEstimate} Members` },
        ],
        statistics: [
          { label: "Pending Licenses", value: `${pendingLicenseCount}` },
          { label: "Orders", value: `${ordersCount}` },
          { label: "Members", value: memberCountEstimate.toLocaleString() },
        ],
      };

    case "fighter": {
      const history = athlete?.fightHistory ?? [];
      const lastFight = history[0];
      const upcoming = athlete?.upcomingFight;
      const bouts = athlete?.matchCount ?? history.length;
      return {
        ...base,
        bannerClass: "from-red-950/95 via-black/90 to-zinc-950/90",
        accentClass: "text-red-200",
        roleTitle: licenseApplication?.status === "approved" ? "Licensed Fighter" : "Fighter",
        subtitle: licenseApplication?.restrictionCode ?? (athlete?.slug ? "Latayanology record" : "Fighter"),
        statusBadge: athlete?.status === "Active" && licenseApplication?.status === "approved" ? "Active License" : officialRecord.statusLabel,
        stats: [
          { label: "Record (W-L-D)", value: athlete?.record ?? "0-0-0", tone: "accent" },
          { label: "Weight Class", value: athlete?.division || answers.weightDivision || "—" },
          { label: "Ranking", value: athlete?.rank ?? officialRecord.rank },
          { label: "Fight Team", value: athlete?.team || club },
          { label: "Coach", value: answers.coachName ?? answers.coachingClub ?? athlete?.coach ?? "—" },
        ],
        secondaryStats: [
          { label: "Medical", value: medicalStatus(licenseApplication), tone: medicalStatus(licenseApplication) === "Valid" ? "verified" : "pending" },
          { label: "License", value: officialRecord.statusLabel, tone: officialRecord.statusTone === "verified" ? "verified" : "pending" },
          { label: "Suspension", value: athlete?.status === "Suspended" ? "Active" : "None" },
          { label: "Next Fight", value: upcoming?.date || "Not scheduled" },
        ],
        quickLinks: [
          { label: "Career Overview", section: "record" },
          { label: "Fight History", section: "history" },
          { label: "Medical Clearance", section: "medical" },
          { label: "Weight Tracking", section: "fighter" },
          { label: "Rankings", section: "rankings" },
          { label: "Championships", section: "achievements" },
          ...(athlete?.slug ? [{ label: "Public Fighter Page", href: `/latayanology/fighters/${athlete.slug}` }] : []),
        ],
        careerSnapshot: [
          {
            icon: "🥊",
            label: "Last Fight",
            value: lastFight ? `${lastFight.result}${lastFight.method ? ` · ${lastFight.method}` : ""}` : "No bouts yet",
            detail: lastFight ? [lastFight.event, lastFight.date].filter(Boolean).join(" · ") : undefined,
          },
          { icon: "🔥", label: "Current Streak", value: `${athlete?.winStreak ?? 0} ${athlete?.winStreak === 1 ? "Win" : "Wins"}` },
          { icon: "🎯", label: "Next Opponent", value: upcoming?.opponent || "Not scheduled" },
        ],
        statistics: [
          { label: "Bouts", value: `${bouts}` },
          { label: "Wins", value: `${athlete?.wins ?? 0}` },
          { label: "Losses", value: `${athlete?.losses ?? 0}` },
          { label: "Draws", value: `${athlete?.draws ?? 0}` },
          { label: "Achievements", value: `${athlete?.achievements.length ?? 0}` },
        ],
      };
    }

    case "coach":
      return {
        ...base,
        bannerClass: "from-sky-950/90 via-black/90 to-zinc-950/90",
        accentClass: "text-sky-200",
        roleTitle: "Licensed Coach",
        subtitle: answers.coachingLevel ?? "Juego Todo",
        stats: [
          { label: "Students", value: answers.numberOfStudents ?? "—" },
          { label: "Licensed Fighters", value: answers.championshipsCoached ?? "—" },
          { label: "Champions Produced", value: answers.championsProduced ?? "—" },
          { label: "Years Coaching", value: answers.yearsCoaching ?? "—" },
          { label: "Certification", value: answers.coachingLevel ?? "—" },
        ],
        secondaryStats: [
          { label: "Upcoming Corners", value: "—" },
          { label: "Club", value: answers.coachingClub ?? club },
        ],
        quickLinks: [
          { label: "Students", section: "coach-tools" },
          { label: "Club", section: "club" },
          { label: "Certifications", section: "certificates" },
          { label: "Events", section: "calendar" },
        ],
        careerSnapshot: [
          { icon: "🏆", label: "Last Student Fight", value: "—" },
          { icon: "🥋", label: "Active Fighters", value: "—" },
          { icon: "📅", label: "Next Corner", value: "—" },
        ],
        statistics: [
          { label: "Students", value: answers.numberOfStudents ?? "—" },
          { label: "Licensed Fighters", value: "—" },
          { label: "Champions", value: answers.championsProduced ?? "—" },
          { label: "Years Coaching", value: answers.yearsCoaching ?? "—" },
          { label: "Events", value: "—" },
        ],
      };

    case "grandmaster":
      return {
        ...base,
        bannerClass: "from-yellow-950/80 via-red-950/70 to-black",
        accentClass: "text-yellow-100",
        roleTitle: "Grand Master",
        subtitle: answers.mainStyle ?? "Juego Todo",
        stats: [
          { label: "System", value: answers.mainStyle ?? "—" },
          { label: "Years Training", value: answers.yearsExperience ?? "—" },
          { label: "Years Teaching", value: answers.yearsCoaching ?? "—" },
          { label: "Schools", value: "—" },
          { label: "Countries", value: "—" },
          { label: "Recognized Since", value: "—" },
        ],
        secondaryStats: [],
        quickLinks: [
          { label: "Hall of Fame", section: "achievements" },
          { label: "Verified Lineage", section: "certificates" },
          { label: "Seminars", section: "calendar" },
          { label: "Biography", section: "membership" },
        ],
        careerSnapshot: [
          { icon: "🥋", label: "Latest Seminar", value: "—" },
          { icon: "🎓", label: "Students Certified", value: "—" },
          { icon: "🏛️", label: "Recent Recognition", value: "—" },
        ],
        statistics: [
          { label: "Schools", value: "—" },
          { label: "Countries", value: "—" },
          { label: "Years Teaching", value: "—" },
          { label: "Seminars", value: "—" },
          { label: "Students", value: "—" },
        ],
      };

    case "referee":
      return {
        ...base,
        bannerClass: "from-amber-950/85 via-black/90 to-zinc-950/90",
        accentClass: "text-amber-200",
        roleTitle: "Official Referee",
        subtitle: answers.refereeLevel ?? "Juego Todo",
        stats: [
          { label: "Official Bouts", value: "—" },
          { label: "Title Matches", value: "—" },
          { label: "Average Rating", value: "—", tone: "accent" },
          { label: "Years Active", value: answers.yearsExperience ?? "—" },
          { label: "Current Status", value: "—", tone: "verified" },
        ],
        secondaryStats: [
          { label: "Upcoming Assignments", value: "—" },
          { label: "Reports Submitted", value: "—", tone: "verified" },
        ],
        quickLinks: [
          { label: "Assignments", section: "official-tools" },
          { label: "Rulebooks", section: "important-documents" },
          { label: "Events Worked", section: "calendar" },
          { label: "Ratings", section: "rankings" },
        ],
        careerSnapshot: [
          { icon: "⚖", label: "Last Event", value: "—" },
          { icon: "📅", label: "Next Assignment", value: "—" },
          { icon: "⭐", label: "Performance Rating", value: "—" },
        ],
        statistics: [
          { label: "Official Bouts", value: "—" },
          { label: "Title Matches", value: "—" },
          { label: "Rating", value: "—" },
          { label: "Assignments", value: "—" },
          { label: "Reports", value: "—" },
        ],
      };

    case "judge":
      return {
        ...base,
        bannerClass: "from-yellow-950/80 via-black/90 to-zinc-950/90",
        accentClass: "text-yellow-200",
        roleTitle: "Official Judge",
        subtitle: answers.judgeLevel ?? "Juego Todo",
        stats: [
          { label: "Events Judged", value: "—" },
          { label: "Scorecards", value: "—" },
          { label: "Accuracy Rating", value: "—", tone: "accent" },
          { label: "Title Events", value: "—" },
        ],
        secondaryStats: [{ label: "Current Assignments", value: "—" }],
        quickLinks: [
          { label: "Assignments", section: "judge-tools" },
          { label: "Events", section: "calendar" },
          { label: "Scores Submitted", section: "certificates" },
          { label: "License", section: "licenses" },
        ],
        careerSnapshot: [
          { icon: "📋", label: "Last Event", value: "—" },
          { icon: "📅", label: "Next Assignment", value: "—" },
          { icon: "✅", label: "Accuracy", value: "—" },
        ],
        statistics: [
          { label: "Events Judged", value: "—" },
          { label: "Scorecards", value: "—" },
          { label: "Accuracy", value: "—" },
          { label: "Title Events", value: "—" },
          { label: "Assignments", value: "—" },
        ],
      };

    case "club_owner":
      return {
        ...base,
        bannerClass: "from-emerald-950/85 via-black/90 to-zinc-950/90",
        accentClass: "text-emerald-200",
        roleTitle: "Affiliated Club",
        subtitle: answers.clubName ?? club,
        displayName: answers.clubName ?? club,
        stats: [
          { label: "Members", value: "—" },
          { label: "Licensed Fighters", value: "—" },
          { label: "Coaches", value: "—" },
          { label: "Events Hosted", value: "—" },
        ],
        secondaryStats: [
          { label: "Club Rank", value: "—", tone: "accent" },
          { label: "Affiliation", value: "—", tone: "verified" },
        ],
        quickLinks: [
          { label: "Club Members", section: "club" },
          { label: "Instructors", section: "coach-tools" },
          { label: "Applications", section: "licenses" },
          { label: "Events", section: "calendar" },
        ],
        careerSnapshot: [
          { icon: "🥋", label: "Club", value: answers.clubName ?? club },
          { icon: "🏆", label: "Club Rank", value: "—" },
          { icon: "📅", label: "Next Event", value: "—" },
        ],
        statistics: [
          { label: "Members", value: "—" },
          { label: "Fighters", value: "—" },
          { label: "Coaches", value: "—" },
          { label: "Events Hosted", value: "—" },
          { label: "Rank", value: "—" },
        ],
      };

    case "grand_council":
      return {
        ...base,
        bannerClass: "from-violet-950/90 via-black/90 to-zinc-950/90",
        accentClass: "text-violet-200",
        roleTitle: "Grand Council",
        subtitle: answers.councilProvince ?? answers.officerRegion ?? region,
        stats: [
          { label: "Officials Managed", value: "—" },
          { label: "Events Sanctioned", value: "—" },
          { label: "Licenses Approved", value: "—" },
          { label: "Years Service", value: answers.yearsInService ?? "—" },
        ],
        secondaryStats: [{ label: "Current Committee", value: answers.councilPosition ?? "—" }],
        quickLinks: [
          { label: "Council Members", section: "council-tools" },
          { label: "Regions", section: "club" },
          { label: "Approvals", href: "/profile?tab=licenses" },
          { label: "Reports", href: "/admin/reports" },
        ],
        careerSnapshot: [
          { icon: "🏛️", label: "Committee", value: answers.councilPosition ?? "—" },
          { icon: "✅", label: "Licenses Approved", value: "—" },
          { icon: "📅", label: "Events Sanctioned", value: "—" },
        ],
        statistics: [
          { label: "Officials", value: "—" },
          { label: "Events", value: "—" },
          { label: "Licenses", value: "—" },
          { label: "Years Service", value: answers.yearsInService ?? "—" },
          { label: "Region", value: region },
        ],
      };

    case "adviser":
      return {
        ...base,
        bannerClass: "from-orange-950/85 via-black/90 to-zinc-950/90",
        accentClass: "text-orange-200",
        roleTitle: "Official Adviser",
        subtitle: answers.adviserPosition ?? answers.areaOfExpertise ?? "Juego Todo",
        stats: [
          { label: "Committee", value: answers.organization ?? "—" },
          { label: "Years", value: answers.yearsExperience ?? "—" },
          { label: "Projects", value: "—" },
        ],
        secondaryStats: [{ label: "Current Assignments", value: "—" }],
        quickLinks: [
          { label: "Assignments", section: "council-tools" },
          { label: "Projects", section: "certificates" },
          { label: "License", section: "licenses" },
        ],
        careerSnapshot: [
          { icon: "📋", label: "Committee", value: answers.organization ?? "—" },
          { icon: "📅", label: "Assignments", value: "—" },
          { icon: "🏛️", label: "Position", value: answers.adviserPosition ?? "—" },
        ],
        statistics: [
          { label: "Projects", value: "—" },
          { label: "Years", value: answers.yearsExperience ?? "—" },
          { label: "Assignments", value: "—" },
          { label: "Committee", value: "—" },
          { label: "License", value: officialRecord.statusLabel },
        ],
      };

    case "staff":
      return {
        ...base,
        bannerClass: "from-zinc-900/95 via-black/90 to-zinc-950/90",
        accentClass: "text-zinc-200",
        roleTitle: "JTGC Staff",
        subtitle: answers.staffPosition ?? "Juego Todo",
        stats: [
          { label: "Department", value: answers.staffPosition ?? "—" },
          { label: "Years Service", value: answers.yearsExperience ?? "—" },
          { label: "Events Supported", value: "—" },
        ],
        secondaryStats: [{ label: "Status", value: "—", tone: "verified" }],
        quickLinks: [
          { label: "Staff Tools", section: "staff-tools" },
          { label: "Events", section: "calendar" },
          { label: "License", section: "licenses" },
        ],
        careerSnapshot: [
          { icon: "🛡️", label: "Role", value: answers.staffPosition ?? "—" },
          { icon: "📅", label: "Next Event", value: "—" },
        ],
        statistics: [
          { label: "Events", value: "—" },
          { label: "Years", value: answers.yearsExperience ?? "—" },
          { label: "Department", value: "—" },
          { label: "Status", value: "—" },
          { label: "License", value: officialRecord.statusLabel },
        ],
      };

    default:
      return {
        ...base,
        bannerClass: "from-red-950/80 via-black/85 to-zinc-950/90",
        accentClass: "text-red-200",
        roleTitle: "Community Member",
        subtitle: getJtgcTierLabel(userData.membershipTier),
        stats: [
          { label: "Member Since", value: new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" }).format(new Date(user.createdAt)) },
          { label: "Membership", value: getJtgcTierLabel(userData.membershipTier) },
          { label: "Saved Events", value: `${userData.savedEvents.length}` },
          { label: "Saved Fighters", value: `${userData.savedFighters.length}` },
          { label: "Favorite Team", value: userData.savedTeams[0] ?? "—" },
          { label: "Upcoming Event", value: userData.savedEvents[0] ?? "—" },
        ],
        secondaryStats: [],
        quickLinks: [
          { label: "Community Rewards", section: "membership" },
          { label: "Exclusive Content", section: "membership" },
          { label: "Discounts", href: "/shop" },
          { label: "Member Benefits", href: "/login?mode=register" },
        ],
        careerSnapshot: [
          { icon: "🎟️", label: "Saved Events", value: `${userData.savedEvents.length}` },
          { icon: "⭐", label: "Saved Fighters", value: `${userData.savedFighters.length}` },
          { icon: "🛍️", label: "Orders", value: `${ordersCount}` },
        ],
        progressLabel: "Community Progress",
        progressValue: Math.min(100, 40 + userData.savedFighters.length * 5 + userData.savedEvents.length * 5),
        progressMeta: userData.membershipTier === "free" ? "Bronze" : userData.membershipTier === "pro" ? "Silver" : "Gold",
        statistics: [
          { label: "Events Saved", value: `${userData.savedEvents.length}` },
          { label: "Saved Fighters", value: `${userData.savedFighters.length}` },
          { label: "Orders", value: `${ordersCount}` },
          { label: "Fan Tier", value: getJtgcTierLabel(userData.membershipTier) },
          { label: "Teams Saved", value: `${userData.savedTeams.length}` },
        ],
      };
  }
}
