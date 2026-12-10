import type { ProfileSectionId } from "@/components/profile/ProfileSidebarNav";
import { barrioBrawlsEvent } from "@/data/shop-tickets";
import type { MemberRecord } from "@/lib/profile/member-record";
import { fanAccessibleTabIds, type PortalExperience } from "@/lib/profile/portal-experience";
import type { ProfileRoleKind, ProfileRoleModule } from "@/lib/profile/role-modules";

export type WorkspaceTabId =
  | "overview"
  | "camp"
  | "activity"
  | "documents"
  | "analytics"
  | "membership-analytics"
  | "shop-analytics"
  | "calendar"
  | "tickets"
  | "orders"
  | "shop"
  | "members"
  | "licenses"
  | "latayanology"
  | "achievements"
  | "page-access"
  | "settings";

export type MobileTabId = "dashboard" | "career" | "credential" | "activity" | "settings";

export type MissionItem = {
  id: string;
  label: string;
  headline: string;
  detail: string;
  actionLabel: string;
  href?: string;
  section?: ProfileSectionId;
  urgent?: boolean;
};

export type StoryKpi = {
  label: string;
  value: string;
  detail?: string;
  href?: string;
  section?: ProfileSectionId;
};

export type CommandAction = {
  id: string;
  label: string;
  keywords: string[];
  href?: string;
  section?: ProfileSectionId;
  tab?: WorkspaceTabId;
};

export const workspaceTabs: { id: WorkspaceTabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "activity", label: "Activity" },
  { id: "documents", label: "Licenses" },
  { id: "analytics", label: "Analytics" },
  { id: "achievements", label: "Achievements" },
  { id: "settings", label: "Settings" },
];

/** Ops workspace tabs — Administrator and Staff accounts only. */
export const adminWorkspaceTabs: { id: WorkspaceTabId; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "calendar", label: "Calendar" },
  { id: "tickets", label: "Tickets" },
  { id: "shop", label: "Shop" },
  { id: "members", label: "Users" },
  { id: "licenses", label: "Licenses" },
  { id: "latayanology", label: "Latayanology" },
  { id: "settings", label: "Settings" },
];

/** Tabs reserved for Administrator or Staff accounts. */
export const opsRestrictedTabIds: WorkspaceTabId[] = [
  "calendar",
  "tickets",
  "orders",
  "shop",
  "members",
  "licenses",
  "latayanology",
  "membership-analytics",
  "shop-analytics",
  "page-access",
];

export function canAccessOpsWorkspaceTab(
  tab: WorkspaceTabId,
  canAccessOpsTabs: boolean,
): boolean {
  if (!opsRestrictedTabIds.includes(tab)) {
    return true;
  }
  return canAccessOpsTabs;
}

/** Fan portals may open Calendar + Latayanology without admin ops access. */
export function canAccessWorkspaceTab(
  tab: WorkspaceTabId,
  canAccessOpsTabs: boolean,
  portalExperience?: PortalExperience | null,
): boolean {
  if (portalExperience === "fan" && fanAccessibleTabIds.includes(tab)) {
    return true;
  }
  return canAccessOpsWorkspaceTab(tab, canAccessOpsTabs);
}

export const fighterWorkspaceTabs: { id: WorkspaceTabId; label: string }[] = [
  { id: "overview", label: "Profile" },
  { id: "camp", label: "Dashboard" },
  { id: "documents", label: "Licenses" },
  { id: "settings", label: "Settings" },
];

export const mobileTabs: { id: MobileTabId; label: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "career", label: "Career" },
  { id: "credential", label: "Credential" },
  { id: "activity", label: "Activity" },
  { id: "settings", label: "Settings" },
];

export function mobileTabToWorkspace(tab: MobileTabId, experience?: PortalExperience): WorkspaceTabId {
  switch (tab) {
    case "dashboard":
      return "overview";
    case "career":
      // Only fighter portals have the camp workspace; other roles stay home.
      return experience && experience !== "fighter" ? "overview" : "camp";
    case "credential":
      return "overview";
    case "activity":
      return "activity";
    case "settings":
      return "settings";
  }
}

/** Map desktop workspace tab to the closest mobile bottom-nav highlight. */
export function deriveMobileTabFromWorkspace(
  activeTab: WorkspaceTabId,
  options: {
    canAccessOpsTabs: boolean;
    isCoachPortal: boolean;
    isFighterPortal?: boolean;
  },
): MobileTabId {
  const { canAccessOpsTabs, isCoachPortal, isFighterPortal } = options;

  if (activeTab === "settings") {
    return "settings";
  }

  if (canAccessOpsTabs) {
    if (activeTab === "shop" || activeTab === "orders") {
      return "career";
    }
    if (activeTab === "licenses") {
      return "activity";
    }
    if (activeTab === "overview") {
      return "dashboard";
    }
    return "dashboard";
  }

  if (isFighterPortal) {
    if (activeTab === "camp") {
      return "career";
    }
    if (activeTab === "overview") {
      return "dashboard";
    }
    return "dashboard";
  }

  if (isCoachPortal) {
    if (activeTab === "documents") {
      return "career";
    }
    if (activeTab === "activity" || activeTab === "analytics") {
      return "activity";
    }
    return "dashboard";
  }

  if (activeTab === "activity") {
    return "activity";
  }
  if (activeTab === "overview") {
    return "dashboard";
  }

  return "dashboard";
}

export function buildMissionItems(role: ProfileRoleModule, memberRecord: MemberRecord): MissionItem[] {
  const pending = memberRecord.statistics.find((s) => s.label.includes("Pending"))?.value ?? "0";

  switch (role.kind) {
    case "admin":
      return [
        {
          id: "licenses",
          label: "Pending Licenses",
          headline: pending,
          detail: "Review license applications awaiting approval",
          actionLabel: "View Queue",
          href: "/profile?tab=licenses",
          urgent: Number.parseInt(pending.replace(/\D/g, ""), 10) > 0,
        },
        {
          id: "shop",
          label: "Store Orders",
          headline: "Open",
          detail: "Approve payments and fulfill shop orders",
          actionLabel: "Open Shop",
          href: "/profile?tab=shop",
        },
        {
          id: "members",
          label: "Users",
          headline: "Directory",
          detail: "Admins, staff, members, fighters, officials and fans",
          actionLabel: "Open Users",
          href: "/profile?tab=members",
        },
        {
          id: "latayanology",
          label: "Latayanology",
          headline: "Roster",
          detail: "Approved fighter licenses in the public Search Fighter database",
          actionLabel: "Open Roster",
          href: "/profile?tab=latayanology",
        },
      ];
    case "fighter":
      {
        const daysUntilEvent = Math.max(
          0,
          Math.ceil((new Date(barrioBrawlsEvent.target).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
        );
        const medical = role.secondaryStats.find((s) => s.label === "Medical")?.value ?? "—";
        const record = role.stats.find((s) => s.label.startsWith("Record"))?.value ?? "0-0-0";
        const publicPage = role.quickLinks.find((link) => link.href?.startsWith("/latayanology/fighters/"));
        return [
        {
          id: "event",
          label: "Next Event",
          headline: daysUntilEvent === 1 ? "1 Day" : `${daysUntilEvent} Days`,
          detail: `Barrio Brawls · ${barrioBrawlsEvent.dateLabel.split(",")[0]}`,
          actionLabel: "View Event",
          href: "/events/barrio-brawls",
          section: "fighter",
        },
        {
          id: "record",
          label: "Fight Record",
          headline: record,
          detail: publicPage ? "From Latayanology" : "No Latayanology record linked yet",
          actionLabel: publicPage ? "Public Page" : "Find My Record",
          href: publicPage?.href ?? "/latayanology",
        },
        {
          id: "medical",
          label: "Medical Clearance",
          headline: medical,
          detail: medical === "Valid" ? "On file" : "Upload a medical certificate",
          actionLabel: "View Status",
          section: "medical",
          urgent: medical !== "Valid",
        },
      ];
      }
    default:
      return role.careerSnapshot.slice(0, 3).map((item, index) => ({
        id: `mission-${index}`,
        label: item.label,
        headline: item.value,
        detail: item.detail ?? "Updated recently",
        actionLabel: "Open",
        section: role.quickLinks[index]?.section,
        href: role.quickLinks[index]?.href,
      }));
  }
}

export function buildStoryKpis(role: ProfileRoleModule): StoryKpi[] {
  return role.stats.slice(0, 4).map((stat) => ({
    label: stat.label,
    value: stat.value,
    detail: stat.tone === "pending" ? "Action required" : stat.tone === "verified" ? "Verified" : undefined,
  }));
}

export function buildCommandActions(role: ProfileRoleModule, isAdmin: boolean): CommandAction[] {
  const memberCredentialActions: CommandAction[] = isAdmin
    ? []
    : [
        { id: "credential", label: "View Digital Credential", keywords: ["credential", "wallet", "card", "id"], tab: "overview" },
        { id: "documents", label: "View Documents", keywords: ["documents", "license", "upload"], tab: "documents" },
      ];

  const base: CommandAction[] = [
    { id: "search-member", label: "Search Member", keywords: ["member", "directory", "find"], href: "/admin/members" },
    { id: "open-reports", label: "Open Reports", keywords: ["reports", "analytics"], href: "/admin/reports" },
    { id: "view-pending", label: "View Pending Licenses", keywords: ["license", "approve", "pending"], href: "/profile?tab=licenses" },
    {
      id: "latayanology-roster",
      label: "Open Latayanology Roster",
      keywords: ["latayanology", "fighter", "roster", "search fighter", "approved"],
      href: "/profile?tab=latayanology",
      tab: "latayanology",
    },
    { id: "issue-card", label: "Issue Card", keywords: ["card", "credential", "id"], href: "/profile?tab=licenses" },
    { id: "calendar", label: "Open Calendar", keywords: ["calendar", "events"], href: "/calendar" },
    { id: "shop", label: "Browse Shop", keywords: ["shop", "gear", "merch"], href: "/shop" },
    { id: "settings", label: "Open Settings", keywords: ["settings", "account"], tab: "settings" },
    ...memberCredentialActions,
  ];

  const roleActions: CommandAction[] = role.quickLinks.map((link, index) => ({
    id: `role-${index}`,
    label: link.label,
    keywords: link.label.toLowerCase().split(/\s+/),
    href: link.href,
    section: link.section,
  }));

  if (isAdmin) {
    return [
      { id: "approve", label: "Approve Licenses", keywords: ["approve", "license"], href: "/profile?tab=licenses" },
      { id: "create-event", label: "Create Event", keywords: ["event", "calendar", "schedule"], tab: "calendar" },
      { id: "create-seminar", label: "Create Seminar", keywords: ["seminar", "clinic", "training"], tab: "calendar" },
      ...base.map((action) =>
        action.id === "calendar" ? { ...action, href: undefined, tab: "calendar" as const } : action,
      ),
      ...roleActions,
    ];
  }

  if (role.kind === "fighter") {
    return [
      { id: "register-event", label: "Register for Event", keywords: ["register", "competition"], section: "competition-entries" },
      { id: "upload-medical", label: "Upload Medical", keywords: ["medical", "clearance"], section: "medical" },
      { id: "rankings", label: "View Rankings", keywords: ["rank", "ranking"], section: "rankings" },
      ...base.filter((a) => !a.href?.startsWith("/admin")),
      ...roleActions,
    ];
  }

  return [...base.filter((a) => !a.href?.startsWith("/admin")), ...roleActions];
}

export function workspaceTitle(kind: ProfileRoleKind): string {
  switch (kind) {
    case "admin":
      return "Platform Operations";
    case "fighter":
      return "Fight Career";
    case "coach":
      return "Coaching Workspace";
    case "grandmaster":
      return "Grand Master Legacy";
    case "referee":
    case "judge":
      return "Official Assignments";
    case "club_owner":
      return "Club Operations";
    case "grand_council":
      return "Council Governance";
    default:
      return "Member Workspace";
  }
}
