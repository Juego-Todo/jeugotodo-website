"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BackButton } from "@/components/BackButton";
import { AuthGateFallback } from "@/components/auth/AuthGateFallback";
import {
  AchievementsSection,
  FightHistorySection,
  FighterAnalyticsSection,
  FighterCardHero,
  PhysicalAttributesCard,
} from "@/components/profile/FighterIdentitySections";
import { AdminMembershipPanel } from "@/components/profile/AdminMembershipPanel";
import {
  AdminMembershipLicenseAnalyticsContent,
  AdminShopAnalyticsContent,
} from "@/components/profile/AdminAnalyticsContent";
import { AdminPageAccessPanel } from "@/components/profile/AdminPageAccessPanel";
import { AdminCalendarPanel } from "@/components/admin/AdminCalendarPanel";
import { AdminLatayanologyPanel } from "@/components/admin/AdminLatayanologyPanel";
import { AdminMemberDirectoryPanel } from "@/components/admin/AdminMemberDirectoryPanel";
import { AdminShopManagerPanel } from "@/components/admin/AdminShopManagerPanel";
import { AdminStoreOrdersPanel } from "@/components/admin/AdminStoreOrdersPanel";
import { ProfileDashboard } from "@/components/profile/dashboard/ProfileDashboard";
import { LicenseApplicationProfileSection } from "@/components/profile/LicenseApplicationProfileSection";
import { ProfileSettingsPanel } from "@/components/profile/ProfileSettingsPanel";
import { MemberClubPanel } from "@/components/profile/member-workspace/MemberClubPanel";
import { MemberCompetitionEntriesPanel } from "@/components/profile/member-workspace/MemberCompetitionEntriesPanel";
import { MemberCertificatesPanel } from "@/components/profile/member-workspace/MemberCertificatesPanel";
import { MemberMedicalPanel } from "@/components/profile/member-workspace/MemberMedicalPanel";
import { MemberMembershipPanel } from "@/components/profile/member-workspace/MemberMembershipPanel";
import { MemberRankingsPanel } from "@/components/profile/member-workspace/MemberRankingsPanel";
import { RoleToolsPanel } from "@/components/profile/member-workspace/RoleToolsPanel";
import { MemberPanelShell, PanelEmptyState } from "@/components/profile/member-workspace/shared";
import type { ProfileSectionId } from "@/components/profile/ProfileSidebarNav";
import type { WorkspaceTabId } from "@/lib/profile/mission-control";
import { canAccessWorkspaceTab } from "@/lib/profile/mission-control";
import { events, fighters, getShopProduct } from "@/data/site";
import { getAdminAssignedTags } from "@/lib/profile/account-tags";
import { buildMemberRecord } from "@/lib/profile/member-record";
import { teams } from "@/data/teams";
import { useAuth } from "@/lib/auth/context";
import { useCommerce } from "@/lib/commerce/context";
import { adminFetch } from "@/lib/auth/admin-fetch";
import { isAdminProfile } from "@/lib/commerce/storage";
import { formatCurrency } from "@/lib/commerce/pricing";
import {
  orderStatusLabels,
  paymentMethodLabels,
} from "@/lib/commerce/types";
import type { LicenseApplication } from "@/data/license-applications";
import { fetchLicenseApplicationByUserId, fetchPendingLicenseApplicationCount } from "@/lib/licenses/storage";
import { buildProfileIdentity } from "@/lib/profile/identity";
import { applyMemberFightRecord, type MemberFightRecord } from "@/lib/profile/fight-record";
import {
  isProfileRoleKind,
  type ProfileRoleKind,
} from "@/lib/profile/role-modules";
import { useProfilePortrait } from "@/lib/profile/use-profile-portrait";

const PROFILE_VIEW_AS_STORAGE_KEY = "jt-profile-view-as";

function resolveSection(tab: string | null): ProfileSectionId {
  const map: Record<string, ProfileSectionId> = {
    overview: "overview",
    profile: "overview",
    membership: "membership",
    licenses: "licenses",
    "important-documents": "important-documents",
    "digital-id": "digital-id",
    calendar: "calendar",
    "competition-entries": "competition-entries",
    certificates: "certificates",
    club: "club",
    payments: "payments",
    medical: "medical",
    rankings: "rankings",
    dashboard: "overview",
    fighter: "fighter",
    record: "record",
    history: "history",
    achievements: "achievements",
    "coach-tools": "coach-tools",
    "official-tools": "official-tools",
    "judge-tools": "judge-tools",
    "council-tools": "council-tools",
    "staff-tools": "staff-tools",
    "admin-members": "admin-members",
    "admin-applications": "admin-applications",
    "admin-licenses": "admin-licenses",
    "admin-reports": "admin-reports",
    orders: "orders",
    wishlist: "wishlist",
    fighters: "saved-fighters",
    teams: "saved-teams",
    events: "events",
    notifications: "notifications",
    settings: "settings",
  };
  return map[tab ?? "overview"] ?? "overview";
}

export function UserProfilePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSection = resolveSection(searchParams.get("tab"));
  const { user, loading, logout } = useAuth();
  const {
    userData,
    orders,
    toggleWishlist,
    toggleSavedFighter,
    toggleSavedEvent,
    toggleSavedTeam,
    markNotificationRead,
  } = useCommerce();

  const [activeSection, setActiveSection] = useState<ProfileSectionId>(initialSection);
  const [activeTab, setActiveTab] = useState<WorkspaceTabId>("overview");
  const [licenseApplication, setLicenseApplication] = useState<LicenseApplication | null>(null);
  const [previewRoleKind, setPreviewRoleKind] = useState<ProfileRoleKind | null>(() => {
    if (typeof window === "undefined") {
      return null;
    }

    const stored = localStorage.getItem(PROFILE_VIEW_AS_STORAGE_KEY);
    return stored && isProfileRoleKind(stored) ? stored : null;
  });
  const { portraitImage, savePortrait, removePortrait } = useProfilePortrait(
    user?.id,
    licenseApplication?.uploads?.profilePhoto,
  );

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login?next=/profile");
    }
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) {
      return;
    }

    void fetchLicenseApplicationByUserId(user.id).then(setLicenseApplication);
  }, [user]);

  const [fightRecord, setFightRecord] = useState<{ userId: string; record: MemberFightRecord | null } | null>(null);

  useEffect(() => {
    if (!user) {
      return;
    }
    let cancelled = false;
    const userId = user.id;
    void adminFetch("/api/member/fighter-record")
      .then(async (response) => {
        if (!response.ok) return null;
        const payload = (await response.json().catch(() => ({}))) as { record?: MemberFightRecord | null };
        return payload.record ?? null;
      })
      .catch(() => null)
      .then((record) => {
        if (!cancelled) setFightRecord({ userId, record });
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const adminAssignedTags = useMemo(
    () => (user ? getAdminAssignedTags(user.id, user.assignedTags) : []),
    [user],
  );
  const [pendingLicenseCount, setPendingLicenseCount] = useState(0);
  const [pendingMembershipCount, setPendingMembershipCount] = useState(0);

  useEffect(() => {
    if (!user || !isAdminProfile(user)) {
      return;
    }

    void fetchPendingLicenseApplicationCount().then(setPendingLicenseCount);

    void adminFetch("/api/admin/membership-applications")
      .then(async (response) => {
        if (!response.ok) return;
        const payload = (await response.json()) as {
          counts?: {
            paymentVerification?: number;
            documentReview?: number;
            actionRequired?: number;
          };
        };
        const total =
          (payload.counts?.paymentVerification ?? 0) +
          (payload.counts?.documentReview ?? 0) +
          (payload.counts?.actionRequired ?? 0);
        setPendingMembershipCount(total);
      })
      .catch(() => undefined);
  }, [user]);
  const effectivePendingLicenseCount = user && isAdminProfile(user) ? pendingLicenseCount : 0;
  const effectivePendingMembershipCount = user && isAdminProfile(user) ? pendingMembershipCount : 0;

  useEffect(() => {
    const tab = searchParams.get("tab");
    if (!user || !isAdminProfile(user)) {
      return;
    }

    const adminRouteMap: Partial<Record<ProfileSectionId, string>> = {
      "admin-members": "/admin/members",
      "admin-reports": "/admin/reports",
      "important-documents": "/admin/documents",
      "official-tools": "/admin/officials",
      "council-tools": "/admin/grand-council",
      notifications: "/admin/announcements",
      settings: "/admin/settings",
    };

    const route = tab ? adminRouteMap[resolveSection(tab)] : undefined;
    if (route) {
      router.replace(route);
    }
  }, [searchParams, user, router]);

  const adminTabDirective =
    searchParams.get("tab") === "membership" ||
    searchParams.get("tab") === "admin-licenses" ||
    searchParams.get("tab") === "licenses"
      ? "licenses"
      : searchParams.get("tab") === "calendar"
        ? "calendar"
        : searchParams.get("tab") === "tickets"
          ? "tickets"
          : searchParams.get("tab") === "shop" || searchParams.get("tab") === "orders"
            ? "shop"
            : searchParams.get("tab") === "members"
              ? "members"
              : searchParams.get("tab") === "latayanology"
                ? "latayanology"
                : null;
  const [lastAdminTabDirective, setLastAdminTabDirective] = useState<string | null>(null);

  if (adminTabDirective && adminTabDirective !== lastAdminTabDirective) {
    setLastAdminTabDirective(adminTabDirective);
    // Keep ops tabs on the hub section so deep-section content (e.g. personal
    // order history for ?tab=orders) does not cover the admin workspace.
    setActiveSection("overview");
    if (adminTabDirective === "licenses") {
      setActiveSection("membership");
      setActiveTab("licenses");
    } else if (adminTabDirective === "calendar") {
      setActiveTab("calendar");
    } else if (adminTabDirective === "tickets") {
      setActiveTab("tickets");
    } else if (adminTabDirective === "shop") {
      setActiveTab("shop");
    } else if (adminTabDirective === "members") {
      setActiveTab("members");
    } else if (adminTabDirective === "latayanology") {
      setActiveTab("latayanology");
    }
  }

  const identity = useMemo(() => {
    if (!user) {
      return null;
    }
    const base = buildProfileIdentity(user, userData);
    const record = fightRecord?.userId === user.id ? fightRecord.record : null;
    if (!record) {
      return base;
    }
    // A claimed Latayanology record makes this member a fighter with their real numbers.
    const athlete = applyMemberFightRecord(base.athlete ?? buildProfileIdentity({ ...user, accountType: "athlete" }, userData).athlete!, record);
    return { ...base, isFighter: true, athlete };
  }, [user, userData, fightRecord]);

  const memberRecord = useMemo(() => {
    if (!user || !identity) {
      return null;
    }
    return buildMemberRecord({
      user,
      userData,
      identity,
      licenseApplication,
      adminAssignedTags,
      isAdmin: isAdminProfile(user),
      ordersCount: orders.length,
      pendingLicenseCount: effectivePendingLicenseCount,
      pendingMembershipCount: effectivePendingMembershipCount,
      previewRoleKind,
    });
  }, [user, userData, identity, licenseApplication, adminAssignedTags, orders.length, effectivePendingLicenseCount, effectivePendingMembershipCount, previewRoleKind]);

  if (!user) {
    return (
      <AuthGateFallback
        loading={loading}
        loadingLabel="Loading profile..."
        redirectHref="/login?next=/profile"
        user={user}
      />
    );
  }

  if (!identity || !memberRecord) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center px-4 pt-8">
        <p className="text-sm font-black uppercase tracking-[0.24em] text-zinc-400">Loading profile...</p>
      </main>
    );
  }

  if (
    !memberRecord.canAccessOpsTabs &&
    !canAccessWorkspaceTab(activeTab, false, memberRecord.portalExperience)
  ) {
    setActiveTab("overview");
  }

  const savedFighters = fighters.filter((fighter) => userData.savedFighters.includes(fighter.slug));
  const savedTeamsList = teams.filter((team) => userData.savedTeams.includes(team.slug));
  const savedEvents = events.filter((event) => userData.savedEvents.includes(event.slug));
  const wishlistProducts = userData.wishlist
    .map((slug) => getShopProduct(slug))
    .filter((product): product is NonNullable<typeof product> => Boolean(product));

  function handleLogout() {
    void logout().then(() => {
      router.push("/login");
    });
  }

  function handleSectionChange(section: ProfileSectionId) {
    if (section === "calendar") {
      if (memberRecord!.canAccessOpsTabs) {
        setActiveSection(section);
        setActiveTab("calendar");
        return;
      }

      router.push("/calendar");
      return;
    }

    setActiveSection(section);

    const isFighterContext = previewRoleKind === "fighter" || memberRecord!.roleModule.kind === "fighter";
    const ops = memberRecord!.canAccessOpsTabs;

    const tabBySection: Partial<Record<ProfileSectionId, WorkspaceTabId>> = {
      overview: "overview",
      profile: "overview",
      dashboard: isFighterContext ? "camp" : "overview",
      membership: ops ? "licenses" : "overview",
      "admin-licenses": ops ? "licenses" : "overview",
      "admin-members": ops ? "members" : "overview",
      settings: "settings",
      licenses: isFighterContext ? "camp" : ops ? "licenses" : "documents",
      "important-documents": ops ? "overview" : "documents",
      "digital-id": ops ? "overview" : "documents",
      achievements: ops ? "settings" : "achievements",
      record: isFighterContext ? "overview" : ops ? "shop" : "analytics",
      fighter: isFighterContext ? "camp" : "analytics",
      "admin-reports": ops ? "shop" : "overview",
      orders: ops ? "shop" : "overview",
      calendar: ops ? "calendar" : "overview",
      events: ops ? "calendar" : "overview",
      "competition-entries": ops ? "tickets" : "overview",
      medical: isFighterContext ? "camp" : "documents",
      history: "activity",
    };

    if (tabBySection[section]) {
      setActiveTab(tabBySection[section]!);
    }
  }

  function handleTabChange(tab: WorkspaceTabId) {
    if (
      !canAccessWorkspaceTab(
        tab,
        memberRecord?.canAccessOpsTabs ?? false,
        memberRecord?.portalExperience,
      )
    ) {
      setActiveTab("overview");
      return;
    }

    if (memberRecord?.portalExperience === "fan" && !memberRecord.canAccessOpsTabs) {
      if (tab === "calendar") {
        router.push("/calendar?from=profile");
        return;
      }
      if (tab === "latayanology") {
        router.push("/latayanology?from=profile");
        return;
      }
    }

    setActiveTab(tab);

    if (memberRecord?.canAccessOpsTabs && (tab === "licenses" || tab === "activity")) {
      setActiveSection("membership");
      router.replace("/profile?tab=licenses", { scroll: false });
      return;
    }

    if (memberRecord?.canAccessOpsTabs && tab === "calendar") {
      router.replace("/profile?tab=calendar", { scroll: false });
      return;
    }

    if (memberRecord?.canAccessOpsTabs && tab === "tickets") {
      router.replace("/profile?tab=tickets", { scroll: false });
      return;
    }

    if (memberRecord?.canAccessOpsTabs && (tab === "shop" || tab === "orders")) {
      router.replace("/profile?tab=shop", { scroll: false });
      return;
    }

    if (memberRecord?.canAccessOpsTabs && tab === "members") {
      router.replace("/profile?tab=members", { scroll: false });
      return;
    }

    if (memberRecord?.canAccessOpsTabs && tab === "latayanology") {
      router.replace("/profile?tab=latayanology", { scroll: false });
    }
  }

  function handleBackToWorkspace() {
    setActiveSection("overview");
    setActiveTab("overview");
  }

  function handleExitViewAs() {
    setPreviewRoleKind(null);
    localStorage.removeItem(PROFILE_VIEW_AS_STORAGE_KEY);
    setActiveSection("overview");
    setActiveTab("overview");
  }

  const hubSections: ProfileSectionId[] = ["overview", "profile", "dashboard", "membership"];
  const isDeepSection = !hubSections.includes(activeSection);

  const documentsContent = memberRecord.canAccessOpsTabs ? null : (
    <div className="mx-auto w-full max-w-2xl">
      <LicenseApplicationProfileSection
        application={licenseApplication}
        requirements={memberRecord.requirements}
        requirementsPercent={memberRecord.requirementsPercent}
        steps={memberRecord.progressSteps}
      />
    </div>
  );

  const achievementsContent =
    identity.athlete ? <AchievementsSection athlete={identity.athlete} /> : (
      <PortalPlaceholderSection
        description="Achievements and league recognitions appear here once earned through sanctioned competition."
        title="Achievements"
      />
    );

  const membershipContent = memberRecord.canAccessOpsTabs ? <AdminMembershipPanel /> : <MemberMembershipPanel />;

  const membershipAnalyticsContent = memberRecord.canAccessOpsTabs ? (
    <AdminMembershipLicenseAnalyticsContent />
  ) : null;
  const shopAnalyticsContent = memberRecord.canAccessOpsTabs ? <AdminShopAnalyticsContent /> : null;

  const pageAccessContent = memberRecord.canAccessOpsTabs ? (
    <AdminPageAccessPanel memberRecord={memberRecord} />
  ) : null;
  const calendarContent = memberRecord.canAccessOpsTabs ? <AdminCalendarPanel /> : null;
  const ticketsContent = memberRecord.canAccessOpsTabs ? (
    <AdminStoreOrdersPanel embedded mode="tickets" />
  ) : null;
  const shopView = searchParams.get("view") === "products" ? "products" : "orders";
  const shopContent = memberRecord.canAccessOpsTabs ? (
    <AdminShopManagerPanel initialView={shopView} />
  ) : null;
  const ordersContent = shopContent;
  const membersContent = memberRecord.canAccessOpsTabs ? <AdminMemberDirectoryPanel embedded /> : null;
  const licensesContent = membershipContent;
  const latayanologyContent = memberRecord.canAccessOpsTabs ? <AdminLatayanologyPanel embedded /> : null;

  const settingsContent = (
    <ProfileSettingsPanel
      accountTypeLabel={memberRecord.accountTypeLabel}
      onLogout={handleLogout}
    />
  );

  const deepSectionContent = isDeepSection ? (
    <div className="space-y-6">
      <BackButton label="Back to Command Center" onClick={handleBackToWorkspace} />
      {renderDeepSection()}
    </div>
  ) : null;

  function renderDeepSection() {
    if (!memberRecord || !identity) return null;
    return (
      <>
        {activeSection === "membership" ? <MemberMembershipPanel /> : null}

        {activeSection === "competition-entries" ? <MemberCompetitionEntriesPanel /> : null}

        {activeSection === "certificates" ? <MemberCertificatesPanel /> : null}

        {activeSection === "club" ? (
          <MemberClubPanel isCoach={identity.isCoach} memberRecord={memberRecord} />
        ) : null}

        {activeSection === "medical" ? <MemberMedicalPanel /> : null}

        {activeSection === "rankings" && identity.athlete ? (
          <MemberRankingsPanel athlete={identity.athlete} fighterName={memberRecord.roleModule.displayName} />
        ) : null}

        {activeSection === "rankings" && !identity.athlete ? (
          <MemberPanelShell
            description="Rankings sync from sanctioned JTGC results once you have a verified fighter profile."
            title="Rankings"
          >
            <PanelEmptyState
              href="/register-for-license"
              linkLabel="Apply for Fighter License"
              message="No athlete profile is linked to this account yet."
            />
          </MemberPanelShell>
        ) : null}

        {activeSection === "payments" || activeSection === "orders" ? (
          <CommerceSection title="Payments & Orders">
            <div className="mb-4 flex justify-end">
              <Link className="text-xs font-black uppercase tracking-[0.16em] text-red-200" href="/orders">
                Full Order History
              </Link>
            </div>
            {orders.length === 0 ? (
              <EmptyPanel href="/shop" linkLabel="Browse Shop" message="No orders yet." />
            ) : (
              orders.map((order) => (
                <div className="glass-panel rounded-[1.5rem] p-5 sm:p-6" key={order.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.18em] text-red-300">
                        {order.payment.referenceNumber}
                      </p>
                      <p className="mt-1 text-sm text-zinc-400">
                        {new Date(order.createdAt).toLocaleDateString()} • {paymentMethodLabels[order.payment.method]}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-2xl text-white">{formatCurrency(order.total)}</p>
                      <p className="text-xs uppercase tracking-[0.14em] text-zinc-400">{orderStatusLabels[order.status]}</p>
                    </div>
                  </div>
                  <ul className="mt-4 space-y-1 text-sm text-zinc-400">
                    {order.items.map((item) => (
                      <li key={item.productSlug}>{item.name} × {item.quantity}</li>
                    ))}
                  </ul>
                  <div className="mt-3 flex gap-2">
                    <Link className="text-xs font-black uppercase tracking-[0.14em] text-red-200" href={`/orders/${order.id}/tracking`}>
                      Tracking
                    </Link>
                    <Link className="text-xs font-black uppercase tracking-[0.14em] text-zinc-400" href={`/orders/${order.id}/invoice`}>
                      Invoice
                    </Link>
                  </div>
                </div>
              ))
            )}
          </CommerceSection>
        ) : null}

        {activeSection === "fighter" && identity.athlete ? (
          <div className="space-y-6">
            <FighterCardHero athlete={identity.athlete} identity={identity} orderCount={orders.length} />
            <PhysicalAttributesCard athlete={identity.athlete} />
          </div>
        ) : null}

        {activeSection === "record" && identity.athlete ? (
          <div className="space-y-6">
            <FighterCardHero athlete={identity.athlete} identity={identity} orderCount={orders.length} />
            <FighterAnalyticsSection athlete={identity.athlete} />
          </div>
        ) : null}

        {activeSection === "history" && identity.athlete ? <FightHistorySection athlete={identity.athlete} /> : null}

        {activeSection === "coach-tools" ? <RoleToolsPanel variant="coach" /> : null}

        {activeSection === "official-tools" ? <RoleToolsPanel variant="official" /> : null}

        {activeSection === "judge-tools" ? <RoleToolsPanel variant="judge" /> : null}

        {activeSection === "council-tools" ? <RoleToolsPanel variant="council" /> : null}

        {activeSection === "staff-tools" ? <RoleToolsPanel variant="staff" /> : null}

        {activeSection === "wishlist" ? (
          <CommerceSection title="Wishlist">
            <div className="grid gap-4 sm:grid-cols-2">
              {wishlistProducts.length === 0 ? (
                <EmptyPanel href="/shop" linkLabel="Explore Gear" message="Your wishlist is empty." />
              ) : (
                wishlistProducts.map((product) => (
                  <div className="glass-panel rounded-[1.5rem] p-5" key={product.slug}>
                    <Link className="font-display text-2xl uppercase text-white hover:text-red-200" href={`/shop/${product.slug}`}>
                      {product.name}
                    </Link>
                    <p className="mt-2 text-sm text-zinc-400">{formatCurrency(product.priceAmount)}</p>
                    <button
                      className="mt-4 text-xs font-black uppercase tracking-[0.16em] text-red-300"
                      onClick={() => toggleWishlist(product.slug)}
                      type="button"
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </CommerceSection>
        ) : null}

        {activeSection === "saved-fighters" ? (
          <CommerceSection title="Saved Fighters">
            <div className="grid gap-4 sm:grid-cols-2">
              {savedFighters.length === 0 ? (
                <EmptyPanel href="/latayanology" linkLabel="Browse LATAYANOLOGY" message="No saved fighters yet." />
              ) : (
                savedFighters.map((fighter) => (
                  <div className="glass-panel rounded-[1.5rem] p-5" key={fighter.slug}>
                    <Link className="font-display text-2xl uppercase text-white" href={`/fighters/${fighter.slug}`}>
                      {fighter.name}
                    </Link>
                    <p className="mt-2 text-sm text-zinc-400">{fighter.division} • {fighter.record}</p>
                    <button
                      className="mt-4 text-xs font-black uppercase tracking-[0.16em] text-red-300"
                      onClick={() => toggleSavedFighter(fighter.slug)}
                      type="button"
                    >
                      Unsave
                    </button>
                  </div>
                ))
              )}
            </div>
          </CommerceSection>
        ) : null}

        {activeSection === "saved-teams" ? (
          <CommerceSection title="Saved Teams">
            <div className="grid gap-4 sm:grid-cols-2">
              {savedTeamsList.length === 0 ? (
                <EmptyPanel href="/teams" linkLabel="Browse Teams" message="No saved teams yet." />
              ) : (
                savedTeamsList.map((team) => (
                  <div className="glass-panel rounded-[1.5rem] p-5" key={team.slug}>
                    <Link className="font-display text-2xl uppercase text-white" href={`/teams/${team.slug}`}>
                      {team.name}
                    </Link>
                    <p className="mt-2 text-sm text-zinc-400">{team.region} • {team.record}</p>
                    <button
                      className="mt-4 text-xs font-black uppercase tracking-[0.16em] text-red-300"
                      onClick={() => toggleSavedTeam(team.slug)}
                      type="button"
                    >
                      Unsave
                    </button>
                  </div>
                ))
              )}
            </div>
          </CommerceSection>
        ) : null}

        {activeSection === "events" || activeSection === "saved-events" ? (
          <CommerceSection title="Saved Events">
            <div className="grid gap-4 sm:grid-cols-2">
              {savedEvents.length === 0 ? (
                <EmptyPanel href="/calendar" linkLabel="View Calendar" message="No saved events yet." />
              ) : (
                savedEvents.map((event) => (
                  <div className="glass-panel rounded-[1.5rem] p-5" key={event.slug}>
                    <Link className="font-display text-2xl uppercase text-white" href={`/events/${event.slug}`}>
                      {event.title}
                    </Link>
                    <p className="mt-2 text-sm text-zinc-400">{event.date} • {event.city}</p>
                    <button
                      className="mt-4 text-xs font-black uppercase tracking-[0.16em] text-red-300"
                      onClick={() => toggleSavedEvent(event.slug)}
                      type="button"
                    >
                      Unsave
                    </button>
                  </div>
                ))
              )}
            </div>
          </CommerceSection>
        ) : null}

        {activeSection === "notifications" ? (
          <CommerceSection title="Notifications">
            {userData.notifications.length === 0 ? (
              <EmptyPanel href="/shop" linkLabel="Shop Now" message="No notifications yet." />
            ) : (
              userData.notifications.map((notification) => (
                <button
                  className={`glass-panel w-full rounded-[1.25rem] p-4 text-left transition ${
                    notification.read ? "opacity-70" : "border-red-500/20"
                  }`}
                  key={notification.id}
                  onClick={() => markNotificationRead(notification.id)}
                  type="button"
                >
                  <p className="font-semibold text-white">{notification.title}</p>
                  <p className="mt-1 text-sm text-zinc-400">{notification.body}</p>
                  <p className="mt-2 text-xs text-zinc-500">{new Date(notification.createdAt).toLocaleString()}</p>
                </button>
              ))
            )}
          </CommerceSection>
        ) : null}
      </>
    );
  }

  return (
    <main className="overflow-hidden px-4 pt-20 sm:px-6 sm:pt-24 lg:px-8 lg:pt-24">
      <section className="relative mx-auto max-w-[90rem] py-6 sm:py-8">
        <div className="cinematic-grid absolute inset-0 opacity-30" aria-hidden />
        <div className="relative">
          <ProfileDashboard
            achievementsContent={achievementsContent}
            calendarContent={calendarContent}
            licensesContent={licensesContent}
            latayanologyContent={latayanologyContent}
            membershipAnalyticsContent={membershipAnalyticsContent}
            membershipContent={membershipContent}
            membersContent={membersContent}
            ordersContent={ordersContent}
            pageAccessContent={pageAccessContent}
            shopAnalyticsContent={shopAnalyticsContent}
            shopContent={shopContent}
            ticketsContent={ticketsContent}
            activeTab={activeTab}
            allowPortraitUpload
            deepSectionContent={deepSectionContent}
            documentsContent={documentsContent}
            identity={identity}
            licenseApplication={licenseApplication}
            memberRecord={memberRecord}
            onExitViewAs={previewRoleKind ? handleExitViewAs : undefined}
            onNavigateSection={handleSectionChange}
            onPortraitRemove={removePortrait}
            onPortraitUpload={savePortrait}
            onTabChange={handleTabChange}
            portraitImage={portraitImage}
            previewRoleKind={previewRoleKind}
            settingsContent={settingsContent}
            user={user}
          />
        </div>
      </section>
    </main>
  );
}
function PortalPlaceholderSection({
  title,
  description,
  ctaHref,
  ctaLabel,
}: {
  title: string;
  description: string;
  ctaHref?: string;
  ctaLabel?: string;
}) {
  return (
    <div className="glass-panel rounded-[1.75rem] p-6 sm:p-8">
      <p className="text-[0.62rem] font-black uppercase tracking-[0.2em] text-[#FF1010]">Member Portal</p>
      <h2 className="font-display mt-2 text-4xl uppercase text-white sm:text-5xl">{title}</h2>
      <p className="mt-4 max-w-2xl text-sm leading-7 text-zinc-400">{description}</p>
      {ctaHref ? (
        <Link
          className="mt-6 inline-flex min-h-11 items-center rounded-full bg-red-600 px-5 py-2.5 text-xs font-black uppercase tracking-[0.18em] text-white"
          href={ctaHref}
        >
          {ctaLabel ?? "Open"} →
        </Link>
      ) : null}
    </div>
  );
}

function CommerceSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <h2 className="font-display text-4xl uppercase text-white">{title}</h2>
      {children}
    </div>
  );
}

function EmptyPanel({ message, href, linkLabel }: { message: string; href: string; linkLabel: string }) {
  return (
    <div className="glass-panel rounded-[1.75rem] p-8 text-center">
      <p className="text-sm text-zinc-400">{message}</p>
      <Link className="mt-4 inline-flex text-xs font-black uppercase tracking-[0.16em] text-red-200" href={href}>
        {linkLabel}
      </Link>
    </div>
  );
}
