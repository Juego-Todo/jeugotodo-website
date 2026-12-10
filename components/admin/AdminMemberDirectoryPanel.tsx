"use client";

import {
  ChevronDown,
  ChevronUp,
  CreditCard,
  Download,
  Eye,
  Filter,
  KeyRound,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Tags,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AdminMemberConfirmDialog,
  AdminMemberDetailDrawer,
  type MemberProfileMode,
} from "@/components/admin/AdminMemberDetailDrawer";
import { AdminPortalHeader } from "@/components/admin/AdminPortalShell";
import { adminFetch } from "@/lib/auth/admin-fetch";
import { MemberBadge, MemberBadgeList } from "@/components/admin/MemberBadge";
import { leadershipStaffAccounts } from "@/data/leadership-staff-accounts";
import { userTypeTags } from "@/data/user-type-tags";
import {
  fetchAdminMemberRecords,
  isUnclaimedFighterRow,
  mergeFighterRosterIntoUsers,
  type DirectoryRosterRow,
  provisionLeadershipStaffMembers,
  type AdminMemberRecord,
} from "@/lib/admin/member-directory";
import {
  resolveAccountBadge,
  resolveRoleBadges,
  memberAccountKind,
  memberSystemAccess,
} from "@/lib/admin/member-badges";
import {
  activeFilterChips,
  computeMemberStats,
  countUserTypes,
  memberUserType,
  USER_TYPE_LABELS,
  USER_TYPE_ORDER,
  type UserType,
  defaultMemberFilters,
  defaultMemberSort,
  filterMembers,
  isTeamMember,
  memberDisplayName,
  memberHasUnlimitedPlan,
  planCaption,
  proStatusCaption,
  sortMembers,
  toggleMemberSort,
  type AccountFilter,
  type CredentialsFilter,
  type JoinedFilter,
  type MemberDirectoryFilters,
  type MemberSort,
  type MemberSortColumn,
  type MembershipFilter,
  type QuickView,
  type RoleFilter,
} from "@/lib/admin/member-directory-filters";
import { getAllOrders } from "@/lib/commerce/storage";

type ConfirmMode = "reset" | "delete" | null;
type OpenPopover = "filter" | "export" | "more" | "add" | null;

const ROLE_FILTER_OPTIONS: Array<{ value: RoleFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "admin_role", label: "Admin" },
  ...Object.values(userTypeTags).map((tag) => ({ value: tag.id as RoleFilter, label: tag.label })),
];

const MEMBERSHIP_OPTIONS: Array<{ value: MembershipFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "unlimited", label: "Unlimited" },
  { value: "pro", label: "Members" },
  { value: "free", label: "Free" },
  { value: "expired", label: "Expired" },
  { value: "pending", label: "Pending" },
];

const ACCOUNT_OPTIONS: Array<{ value: AccountFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "fan", label: "Fan" },
  { value: "staff", label: "Team" },
];

const CREDENTIAL_OPTIONS: Array<{ value: CredentialsFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "licensed", label: "Licensed" },
  { value: "pending", label: "Pending" },
  { value: "none", label: "None" },
];

const JOINED_OPTIONS: Array<{ value: JoinedFilter; label: string }> = [
  { value: "all", label: "Any time" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
];

function StatusPill({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "success" | "warn" | "danger" | "accent";
}) {
  const tones = {
    muted: "border-white/10 bg-white/[0.04] text-zinc-400",
    success: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
    warn: "border-amber-400/30 bg-amber-400/10 text-amber-100",
    danger: "border-red-400/30 bg-red-400/10 text-red-200",
    accent: "border-[#FFCF6A]/30 bg-[#FFCF6A]/10 text-[#FFCF6A]",
  };
  return (
    <span className={`inline-flex rounded-md border px-1.5 py-0.5 text-[0.55rem] font-black uppercase tracking-[0.12em] ${tones[tone]}`}>
      {children}
    </span>
  );
}

function MembershipCell({ member }: { member: AdminMemberRecord }) {
  if (isUnclaimedFighterRow(member)) {
    return <StatusPill>No login</StatusPill>;
  }
  if (memberHasUnlimitedPlan(member)) {
    return <StatusPill tone="accent">Unlimited</StatusPill>;
  }
  if (!member.proResolved) {
    return <StatusPill tone="warn">Unknown</StatusPill>;
  }
  if (!member.proEntitled && member.proStatus === "none") {
    return <StatusPill>Free</StatusPill>;
  }
  const tone =
    member.proEntitled && (member.proStatus === "active" || member.proStatus === "cancelled")
      ? member.proStatus === "active"
        ? "success"
        : "warn"
      : member.proStatus === "expired" || member.proStatus === "past_due"
        ? "danger"
        : member.proStatus === "pending"
          ? "accent"
          : "warn";
  return <StatusPill tone={tone}>Pro · {proStatusCaption(member.proStatus, member.proEntitled)}</StatusPill>;
}

function RolesCell({ member }: { member: AdminMemberRecord }) {
  return (
    <MemberBadgeList
      badges={resolveRoleBadges(member)}
      empty="—"
      limit={2}
      overflowTitle="All roles"
    />
  );
}

function AccountCell({ member }: { member: AdminMemberRecord }) {
  return <MemberBadge {...resolveAccountBadge(member)} />;
}

function SortableColumnHeader({
  label,
  column,
  sort,
  onSort,
}: {
  label: string;
  column: MemberSortColumn;
  sort: MemberSort;
  onSort: (column: MemberSortColumn) => void;
}) {
  const active = sort.column === column;
  return (
    <th className="px-3 py-2.5 text-left">
      <button
        aria-label={`Sort by ${label}${active ? `, ${sort.direction === "asc" ? "ascending" : "descending"}` : ""}`}
        className={`inline-flex items-center gap-1 text-[0.62rem] font-semibold uppercase tracking-[0.14em] transition ${
          active ? "text-white" : "text-zinc-500 hover:text-zinc-300"
        }`}
        onClick={() => onSort(column)}
        type="button"
      >
        {label}
        <span className={active ? "opacity-100" : "opacity-35"} aria-hidden>
          {active && sort.direction === "asc" ? (
            <ChevronUp size={12} strokeWidth={2.5} />
          ) : (
            <ChevronDown size={12} strokeWidth={active ? 2.5 : 2} />
          )}
        </span>
      </button>
    </th>
  );
}

function ToolbarButton({
  label,
  ariaLabel,
  active,
  badge,
  onClick,
  children,
}: {
  label: string;
  ariaLabel: string;
  active?: boolean;
  badge?: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      aria-expanded={active}
      aria-label={ariaLabel}
      className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
        active
          ? "border-white/20 bg-white/[0.08] text-white"
          : "border-white/10 bg-transparent text-zinc-400 hover:border-white/20 hover:text-zinc-200"
      }`}
      onClick={onClick}
      title={ariaLabel}
      type="button"
    >
      {children}
      {label ? <span className="hidden sm:inline">{label}</span> : null}
      {badge && badge > 0 ? (
        <span className="ml-0.5 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-[#FF1010]/20 px-1 text-[0.65rem] font-semibold text-[#ffb4b4]">
          {badge}
        </span>
      ) : null}
    </button>
  );
}

function PopoverShell({
  title,
  onClose,
  children,
  className = "",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <>
      <button
        aria-label="Close"
        className="fixed inset-0 z-30 bg-black/50 md:bg-transparent"
        onClick={onClose}
        type="button"
      />
      <div
        className={`fixed inset-x-0 bottom-0 z-40 max-h-[80vh] overflow-y-auto rounded-t-2xl border border-white/10 bg-[#111] p-4 shadow-2xl md:absolute md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mt-2 md:max-h-[min(70vh,28rem)] md:w-72 md:rounded-xl ${className}`}
        role="dialog"
      >
        <div className="mb-3 flex items-center justify-between md:mb-2">
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.14em] text-zinc-500">{title}</p>
          <button
            aria-label="Close panel"
            className="rounded-md p-1 text-zinc-500 transition hover:text-white md:hidden"
            onClick={onClose}
            type="button"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

function FilterFieldGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[0.65rem] font-medium uppercase tracking-[0.12em] text-zinc-500">{label}</p>
      {children}
    </div>
  );
}

function CompactSelect<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <select
      aria-label={ariaLabel}
      className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-sm text-zinc-200 outline-none transition focus:border-white/25"
      onChange={(event) => onChange(event.target.value as T)}
      value={value}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

function downloadMembersCsv(rows: AdminMemberRecord[], filename: string) {
  const header = ["First Name", "Last Name", "Username", "Email", "Account", "Role", "Membership", "City", "Joined", "Member ID"];
  const lines = [
    header.join(","),
    ...rows.map((member) =>
      [
        member.firstName === "—" ? "" : member.firstName,
        member.lastName === "—" ? "" : member.lastName,
        member.username === "—" ? "" : member.username,
        member.email,
        memberAccountKind(member) === "staff" || isTeamMember(member)
          ? "Team"
          : memberAccountKind(member) === "fighter"
            ? "Fighter"
            : "Fan",
        memberSystemAccess(member) === "admin" ? "Admin" : "User",
        planCaption(member),
        member.city,
        member.memberSince,
        member.proMembershipId ?? "",
      ]
        .map((value) => `"${String(value).replaceAll('"', '""')}"`)
        .join(","),
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function filtersForQuickView(_view: QuickView): MemberDirectoryFilters {
  // User-type chips filter by type (see filterMembers); they reset the advanced filters.
  return defaultMemberFilters;
}

const USER_TYPE_TONES: Record<UserType, string> = {
  admin: "border-[#FFCF6A]/35 bg-[#FFCF6A]/10 text-[#FFCF6A]",
  staff: "border-sky-400/30 bg-sky-400/10 text-sky-200",
  member: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  fighter: "border-[#FF1010]/40 bg-[#FF1010]/12 text-[#ffb4b4]",
  official: "border-violet-400/30 bg-violet-400/10 text-violet-200",
  fan: "border-white/10 bg-white/[0.04] text-zinc-400",
};

function UserTypeCell({ member }: { member: AdminMemberRecord }) {
  const type = memberUserType(member);
  const claim = member.fighterRecord?.status;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
    <span
      className={`inline-flex whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[0.55rem] font-black uppercase tracking-[0.12em] ${USER_TYPE_TONES[type]}`}
      title={USER_TYPE_LABELS[type].full}
    >
      {USER_TYPE_LABELS[type].short}
    </span>
    {claim ? (
      <span
        className={`inline-flex whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[0.55rem] font-black uppercase tracking-[0.12em] ${
          claim === "claimed"
            ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
            : "border-white/10 bg-white/[0.03] text-zinc-500"
        }`}
        title={claim === "claimed" ? "Owns their Latayanology fighter record" : "Fighter record with no login yet"}
      >
        {claim === "claimed" ? "Claimed" : "Unclaimed"}
      </span>
    ) : null}
    </span>
  );
}

function useIsDesktopViewport(breakpointPx = 768): boolean | null {
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const media = window.matchMedia(`(min-width: ${breakpointPx}px)`);
    const sync = () => setIsDesktop(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [breakpointPx]);

  return isDesktop;
}

function RowActions({
  member,
  open,
  mobile,
  onToggle,
  onClose,
  onView,
  onEdit,
  onPro,
  onTags,
  onReset,
  onDelete,
}: {
  member: AdminMemberRecord;
  open: boolean;
  mobile: boolean;
  onToggle: () => void;
  onClose: () => void;
  onView: () => void;
  onEdit: () => void;
  onPro: () => void;
  onTags: () => void;
  onReset: () => void;
  onDelete: () => void;
}) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuStyle, setMenuStyle] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    if (!open || mobile || !buttonRef.current) {
      setMenuStyle(null);
      return;
    }

    function placeMenu() {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) {
        setMenuStyle(null);
        return;
      }

      const menuWidth = 220;
      const gap = 8;
      const estimatedHeight = menuRef.current?.offsetHeight || 280;
      const spaceBelow = window.innerHeight - rect.bottom - gap;
      const spaceAbove = rect.top - gap;
      const openUpward = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;

      const top = openUpward
        ? Math.max(8, rect.top - estimatedHeight - gap)
        : Math.min(rect.bottom + gap, window.innerHeight - estimatedHeight - 8);

      const left = Math.min(
        Math.max(8, rect.right - menuWidth),
        window.innerWidth - menuWidth - 8,
      );

      setMenuStyle({ top, left });
    }

    placeMenu();
    // Re-measure after menu mounts so flip uses real height.
    const frame = window.requestAnimationFrame(placeMenu);
    window.addEventListener("resize", placeMenu);
    window.addEventListener("scroll", placeMenu, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", placeMenu);
      window.removeEventListener("scroll", placeMenu, true);
    };
  }, [open, mobile]);

  useEffect(() => {
    if (!open) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  function runAction(action: () => void) {
    onClose();
    action();
  }

  const manageItems = [
    { label: "Edit member", action: onEdit, icon: Pencil },
    { label: "Membership", action: onPro, icon: CreditCard },
    { label: "Roles & tags", action: onTags, icon: Tags },
  ];

  const menuBody = (
    <>
      <p className="px-3 pb-1 pt-2 text-[0.58rem] font-semibold uppercase tracking-[0.14em] text-zinc-600">
        View
      </p>
      <button
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-zinc-300 transition hover:bg-white/5 hover:text-white"
        onClick={() => runAction(onView)}
        role="menuitem"
        type="button"
      >
        <Eye size={14} className="shrink-0 text-zinc-500" aria-hidden />
        View profile
      </button>

      <p className="px-3 pb-1 pt-2 text-[0.58rem] font-semibold uppercase tracking-[0.14em] text-zinc-600">
        Manage
      </p>
      {manageItems.map((item) => (
        <button
          className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-zinc-300 transition hover:bg-white/5 hover:text-white"
          key={item.label}
          onClick={() => runAction(item.action)}
          role="menuitem"
          type="button"
        >
          <item.icon size={14} className="shrink-0 text-zinc-500" aria-hidden />
          {item.label}
        </button>
      ))}

      <p className="px-3 pb-1 pt-2 text-[0.58rem] font-semibold uppercase tracking-[0.14em] text-zinc-600">
        Account
      </p>
      <button
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs text-zinc-300 transition hover:bg-white/5 hover:text-white"
        onClick={() => runAction(onReset)}
        role="menuitem"
        type="button"
      >
        <KeyRound size={14} className="shrink-0 text-zinc-500" aria-hidden />
        Reset password
      </button>

      <div className="my-1 border-t border-white/10" />
      <button
        className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-xs text-red-300 transition hover:bg-red-500/10"
        onClick={() => runAction(onDelete)}
        role="menuitem"
        type="button"
      >
        <Trash2 size={14} className="shrink-0" aria-hidden />
        Delete account
      </button>
    </>
  );

  const portal =
    open && typeof document !== "undefined"
      ? createPortal(
          mobile ? (
            <>
              <button
                aria-label="Close actions"
                className="fixed inset-0 z-[50] bg-black/60"
                onClick={onClose}
                type="button"
              />
              <div
                className="fixed inset-x-0 bottom-0 z-[51] rounded-t-2xl border border-white/10 bg-[#111] pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 shadow-2xl"
                role="menu"
              >
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/15" aria-hidden />
                <div className="px-4 pb-2">
                  <p className="text-sm font-semibold text-white">{memberDisplayName(member)}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    @{member.username !== "—" ? member.username : "no-username"}
                  </p>
                </div>
                <div className="max-h-[70vh] overflow-y-auto py-1">{menuBody}</div>
                <div className="border-t border-white/10 px-4 py-3">
                  <button
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-white/12 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-300"
                    onClick={onClose}
                    type="button"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </>
          ) : menuStyle ? (
            <>
              <button
                aria-label="Close actions menu"
                className="fixed inset-0 z-[50] cursor-default bg-transparent"
                onClick={onClose}
                type="button"
              />
              <div
                className="fixed z-[51] w-[13.75rem] overflow-hidden rounded-xl border border-white/10 bg-[#111] py-1 shadow-2xl"
                ref={menuRef}
                role="menu"
                style={{ top: menuStyle.top, left: menuStyle.left }}
              >
                {menuBody}
              </div>
            </>
          ) : null,
          document.body,
        )
      : null;

  return (
    <>
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Actions for ${memberDisplayName(member)}`}
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-zinc-400 transition hover:border-white/25 hover:text-white"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onToggle();
        }}
        onMouseDown={(event) => event.stopPropagation()}
        ref={buttonRef}
        type="button"
      >
        <MoreHorizontal size={15} aria-hidden />
      </button>
      {portal}
    </>
  );
}

export function AdminMemberDirectoryPanel({ embedded = false }: { embedded?: boolean }) {
  const [members, setMembers] = useState<AdminMemberRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [proLoadError, setProLoadError] = useState("");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search);
  const [filters, setFilters] = useState<MemberDirectoryFilters>(defaultMemberFilters);
  const [quickView, setQuickView] = useState<QuickView>("all");
  const [sort, setSort] = useState<MemberSort>(defaultMemberSort);
  const [menuUserId, setMenuUserId] = useState<string | null>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<Set<string>>(() => new Set());
  const [drawerMember, setDrawerMember] = useState<AdminMemberRecord | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [profileMode, setProfileMode] = useState<MemberProfileMode>("view");
  const [confirmMode, setConfirmMode] = useState<ConfirmMode>(null);
  const [provisionStatus, setProvisionStatus] = useState("");
  const [provisioning, setProvisioning] = useState(false);
  const [openPopover, setOpenPopover] = useState<OpenPopover>(null);
  const autoProvisionedRef = useRef(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const searchValueRef = useRef(search);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const refreshRequestIdRef = useRef(0);
  const isDesktop = useIsDesktopViewport();

  const refreshMembers = useCallback(() => {
    const requestId = ++refreshRequestIdRef.current;
    void getAllOrders()
      .then((orders) => fetchAdminMemberRecords(orders))
      .then(({ records, proLoadError: nextProLoadError }) => {
        if (requestId !== refreshRequestIdRef.current) return;

        setProLoadError(nextProLoadError ?? "");
        setError("");
        setLoaded(true);
        setMembers((previous) => {
          if (!nextProLoadError) {
            return records;
          }
          if (previous.length === 0) {
            // First load failed — records already marked proResolved=false.
            return records;
          }
          // Preserve previously known Pro fields when a later Pro fetch fails.
          const previousById = new Map(previous.map((member) => [member.userId, member]));
          return records.map((record) => {
            const prior = previousById.get(record.userId);
            if (!prior?.proResolved) return record;
            return {
              ...record,
              proResolved: true,
              proStatus: prior.proStatus,
              proEntitled: prior.proEntitled,
              proMembershipId: prior.proMembershipId,
              proExpiresAt: prior.proExpiresAt,
              proPaymentStatus: prior.proPaymentStatus,
            };
          });
        });
        setDrawerMember((current) => {
          if (!current) return current;
          if (requestId !== refreshRequestIdRef.current) return current;
          const next = records.find((record) => record.userId === current.userId);
          if (!next) {
            setDrawerOpen(false);
            return null;
          }
          if (nextProLoadError && current.proResolved) {
            return {
              ...next,
              proResolved: true,
              proStatus: current.proStatus,
              proEntitled: current.proEntitled,
              proMembershipId: current.proMembershipId,
              proExpiresAt: current.proExpiresAt,
              proPaymentStatus: current.proPaymentStatus,
            };
          }
          return next;
        });
      })
      .catch((caught) => {
        if (requestId !== refreshRequestIdRef.current) return;
        setError(caught instanceof Error ? caught.message : "Unable to load users.");
        setLoaded(true);
      });
  }, []);

  function openProfile(member: AdminMemberRecord, mode: MemberProfileMode = "view") {
    setConfirmMode(null);
    setDrawerMember(member);
    setDrawerOpen(true);
    setProfileMode(mode);
    setMenuUserId(null);
  }

  function openConfirm(member: AdminMemberRecord, mode: Exclude<ConfirmMode, null>) {
    // Keep member for the confirm dialog, but close the drawer so we never stack
    // drawer → modal (one primary surface at a time).
    setDrawerMember(member);
    setDrawerOpen(false);
    setProfileMode("view");
    setConfirmMode(mode);
    setMenuUserId(null);
  }

  function closeDrawer() {
    setDrawerOpen(false);
    setDrawerMember(null);
    setProfileMode("view");
    setConfirmMode(null);
  }

  const [roster, setRoster] = useState<DirectoryRosterRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    void adminFetch("/api/admin/fighter-claim-invites?view=roster")
      .then(async (response) => {
        if (!response.ok) return;
        const payload = (await response.json().catch(() => null)) as { roster?: DirectoryRosterRow[] } | null;
        if (!cancelled) setRoster(payload?.roster ?? []);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const allMembers = useMemo(() => mergeFighterRosterIntoUsers(members, roster), [members, roster]);
  const unclaimedCount = allMembers.length - members.length;
  const unclaimedWithEmail = useMemo(
    () => allMembers.filter((member) => isUnclaimedFighterRow(member) && member.fighterRecord?.hasEmail).length,
    [allMembers],
  );

  function openDrawer(member: AdminMemberRecord) {
    if (isUnclaimedFighterRow(member)) {
      window.open(`/latayanology/fighters/${member.fighterRecord?.slug}`, "_blank", "noopener");
      return;
    }
    openProfile(member, "view");
  }

  const createLeadershipAccounts = useCallback(async () => {
    setProvisioning(true);
    setProvisionStatus("Creating leadership accounts...");
    setOpenPopover(null);
    try {
      const result = await provisionLeadershipStaffMembers();
      const createdCount = result?.results?.filter((entry) => entry.ok && entry.created).length ?? 0;
      const updatedCount = result?.results?.filter((entry) => entry.ok && !entry.created).length ?? 0;
      const failed = result?.results?.filter((entry) => !entry.ok) ?? [];

      if (failed.length > 0) {
        setProvisionStatus(
          `Created ${createdCount}, updated ${updatedCount}. Failed: ${failed
            .map((entry) => `${entry.email} (${entry.error ?? "error"})`)
            .join("; ")}`,
        );
      } else if (createdCount > 0) {
        setProvisionStatus(
          `Created ${createdCount} leadership account${createdCount === 1 ? "" : "s"} with the temporary password.`,
        );
      } else {
        setProvisionStatus("Leadership accounts are already in the directory.");
      }
      refreshMembers();
    } catch (caught) {
      setProvisionStatus(caught instanceof Error ? caught.message : "Unable to create leadership accounts.");
    } finally {
      setProvisioning(false);
    }
  }, [refreshMembers]);

  useEffect(() => {
    searchValueRef.current = search;
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => refreshMembers(), 0);
    return () => window.clearTimeout(timer);
  }, [refreshMembers]);

  useEffect(() => {
    if (!loaded || autoProvisionedRef.current) return;
    const existing = new Set(members.map((member) => member.email.trim().toLowerCase()));
    const missing = leadershipStaffAccounts.some((account) => !existing.has(account.email));
    if (!missing) return;
    autoProvisionedRef.current = true;
    const timer = window.setTimeout(() => {
      void createLeadershipAccounts();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [createLeadershipAccounts, loaded, members]);

  useEffect(() => {
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") refreshMembers();
    }
    window.addEventListener("focus", refreshMembers);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("focus", refreshMembers);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [refreshMembers]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (event.key === "Escape") {
        if (openPopover) {
          setOpenPopover(null);
          return;
        }
        if (document.activeElement === searchRef.current && searchValueRef.current) {
          setSearch("");
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openPopover]);

  const stats = useMemo(() => computeMemberStats(members), [members]);

  const filteredMembers = useMemo(
    () =>
      sortMembers(
        filterMembers(allMembers, { search: deferredSearch, filters, quickView }),
        sort,
      ),
    [allMembers, deferredSearch, filters, quickView, sort],
  );

  const chips = useMemo(() => activeFilterChips(filters), [filters]);
  const activeFilterCount = chips.length;

  function applyQuickView(view: QuickView) {
    setQuickView(view);
    setFilters(filtersForQuickView(view));
    setOpenPopover(null);
  }

  function updateFilter<K extends keyof MemberDirectoryFilters>(key: K, value: MemberDirectoryFilters[K]) {
    setFilters((current) => {
      const next = { ...current, [key]: value };
      setQuickView("all");
      return next;
    });
  }

  function clearFilters() {
    setFilters(defaultMemberFilters);
    setQuickView("all");
    setSearch("");
    setOpenPopover(null);
  }

  function clearFilterChipsOnly() {
    setFilters(defaultMemberFilters);
    setQuickView("all");
  }

  function applySortColumn(column: MemberSortColumn) {
    setSort((current) => toggleMemberSort(current, column));
  }

  function exportMembers(scope: "view" | "all" | "selected") {
    const rows =
      scope === "view"
        ? filteredMembers
        : scope === "selected"
          ? filteredMembers.filter((member) => selectedUserIds.has(member.userId))
          : members;
    if (rows.length === 0) {
      setOpenPopover(null);
      return;
    }
    downloadMembersCsv(
      rows,
      scope === "view"
        ? "juegotodo-members-current-view.csv"
        : scope === "selected"
          ? "juegotodo-members-selected.csv"
          : "juegotodo-members-all.csv",
    );
    setOpenPopover(null);
  }

  function toggleMemberSelected(userId: string) {
    setSelectedUserIds((current) => {
      const next = new Set(current);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedUserIds((current) => {
      const visibleIds = filteredMembers.map((member) => member.userId);
      const allSelected = visibleIds.length > 0 && visibleIds.every((id) => current.has(id));
      if (allSelected) {
        const next = new Set(current);
        for (const id of visibleIds) next.delete(id);
        return next;
      }
      const next = new Set(current);
      for (const id of visibleIds) next.add(id);
      return next;
    });
  }

  function clearSelection() {
    setSelectedUserIds(new Set());
  }

  const selectedCount = useMemo(() => {
    let count = 0;
    for (const member of filteredMembers) {
      if (selectedUserIds.has(member.userId)) count += 1;
    }
    return count;
  }, [filteredMembers, selectedUserIds]);

  const allVisibleSelected =
    filteredMembers.length > 0 && filteredMembers.every((member) => selectedUserIds.has(member.userId));
  const someVisibleSelected = selectedCount > 0 && !allVisibleSelected;

  function togglePopover(next: OpenPopover) {
    setOpenPopover((current) => (current === next ? null : next));
    setMenuUserId(null);
  }

  const typeCounts = countUserTypes(allMembers);
  const quickViews: Array<{ id: QuickView; label: string; title: string; count: number }> = [
    { id: "all", label: "All users", title: "Every account and fighter record", count: allMembers.length },
    ...USER_TYPE_ORDER.map((type) => ({
      id: type,
      label: USER_TYPE_LABELS[type].plural,
      title: USER_TYPE_LABELS[type].full,
      count: typeCounts[type],
    })),
  ];

  return (
    <div className="space-y-3">
      {embedded ? null : (
        <AdminPortalHeader
          description="Everyone with a Juego Todo login: admins, staff, members, fighters, officials and fans."
          tag="Administration"
          title="Users"
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
          {embedded ? <h2 className="font-display text-3xl uppercase leading-none text-white">Users</h2> : null}
          <p className="text-sm text-zinc-400">
            {loaded
              ? `${allMembers.length} users · ${members.length} with a login · ${unclaimedCount} unclaimed fighter records`
              : "Loading users…"}
          </p>
        </div>

        <div className="relative">
          <button
            aria-expanded={openPopover === "add"}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#FF1010] px-3.5 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-[#ff2a2a]"
            onClick={() => togglePopover("add")}
            type="button"
          >
            <Plus size={14} aria-hidden />
            Add User
            <ChevronDown size={14} aria-hidden />
          </button>
          {openPopover === "add" ? (
            <PopoverShell title="Add user" onClose={() => setOpenPopover(null)} className="md:w-64">
              <button
                className="block w-full rounded-lg px-3 py-2.5 text-left text-sm text-zinc-200 transition hover:bg-white/5 disabled:opacity-50"
                disabled={provisioning}
                onClick={() => void createLeadershipAccounts()}
                type="button"
              >
                Add leadership accounts
              </button>
              <p className="mt-1 px-1 text-xs leading-relaxed text-zinc-500">
                Provisions configured leadership staff with temporary passwords.
              </p>
            </PopoverShell>
          ) : null}
        </div>
      </div>

      <FighterRecordsNotice unclaimed={unclaimedCount} withEmail={unclaimedWithEmail} />

      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="User types">
        {quickViews.map((view) => (
          <button
            aria-selected={quickView === view.id}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[0.65rem] font-semibold uppercase tracking-[0.1em] transition ${
              quickView === view.id
                ? "border-[#FF1010]/40 bg-[#FF1010]/12 text-[#ffb4b4]"
                : "border-white/10 text-zinc-400 hover:border-white/20 hover:text-zinc-200"
            }`}
            key={view.id}
            onClick={() => applyQuickView(view.id)}
            role="tab"
            title={view.title}
            type="button"
          >
            {view.label}
            <span className={quickView === view.id ? "text-[#ffb4b4]/70" : "text-zinc-600"}>
              {loaded ? view.count : "—"}
            </span>
          </button>
        ))}
      </div>

      <div className="space-y-3" ref={toolbarRef}>
        <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" size={15} aria-hidden />
            <input
              className="w-full rounded-lg border border-transparent bg-transparent py-2 pl-9 pr-9 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-white/10"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search users by name, email, username, city or member ID..."
              ref={searchRef}
              spellCheck={false}
              value={search}
            />
            <button
              aria-hidden={!search}
              aria-label="Clear search"
              className={`absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-zinc-500 transition-opacity hover:text-white ${
                search ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
              onClick={() => {
                setSearch("");
                searchRef.current?.focus();
              }}
              tabIndex={search ? 0 : -1}
              type="button"
            >
              <X size={14} />
            </button>
          </div>

          <div className="relative flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
            <ToolbarButton
              active={openPopover === "filter"}
              ariaLabel="Filter members"
              badge={activeFilterCount}
              label="Filter"
              onClick={() => togglePopover("filter")}
            >
              <Filter size={14} aria-hidden />
            </ToolbarButton>

            <ToolbarButton
              active={openPopover === "export"}
              ariaLabel="Export members"
              label="Export"
              onClick={() => togglePopover("export")}
            >
              <Download size={14} aria-hidden />
            </ToolbarButton>

            <ToolbarButton
              active={openPopover === "more"}
              ariaLabel="More member actions"
              label=""
              onClick={() => togglePopover("more")}
            >
              <MoreHorizontal size={14} aria-hidden />
            </ToolbarButton>

            {openPopover === "filter" ? (
              <PopoverShell title="Filter members" onClose={() => setOpenPopover(null)} className="md:w-80">
                <div className="space-y-4">
                  <FilterFieldGroup label="Membership">
                    <CompactSelect
                      ariaLabel="Membership filter"
                      onChange={(value) => updateFilter("membership", value)}
                      options={MEMBERSHIP_OPTIONS}
                      value={filters.membership}
                    />
                  </FilterFieldGroup>
                  <FilterFieldGroup label="Account">
                    <CompactSelect
                      ariaLabel="Account filter"
                      onChange={(value) => updateFilter("account", value)}
                      options={ACCOUNT_OPTIONS}
                      value={filters.account}
                    />
                  </FilterFieldGroup>
                  <FilterFieldGroup label="Credentials">
                    <CompactSelect
                      ariaLabel="Credentials filter"
                      onChange={(value) => updateFilter("credentials", value)}
                      options={CREDENTIAL_OPTIONS}
                      value={filters.credentials}
                    />
                  </FilterFieldGroup>
                  <FilterFieldGroup label="Role">
                    <CompactSelect
                      ariaLabel="Role filter"
                      onChange={(value) => updateFilter("role", value)}
                      options={ROLE_FILTER_OPTIONS}
                      value={filters.role}
                    />
                  </FilterFieldGroup>
                  <FilterFieldGroup label="Joined">
                    <CompactSelect
                      ariaLabel="Joined filter"
                      onChange={(value) => updateFilter("joined", value)}
                      options={JOINED_OPTIONS}
                      value={filters.joined}
                    />
                  </FilterFieldGroup>
                  {activeFilterCount > 0 ? (
                    <button
                      className="text-xs font-medium text-[#FF1010] transition hover:text-[#ff3a3a]"
                      onClick={clearFilterChipsOnly}
                      type="button"
                    >
                      Clear all filters
                    </button>
                  ) : null}
                </div>
              </PopoverShell>
            ) : null}

            {openPopover === "export" ? (
              <PopoverShell title="Export members" onClose={() => setOpenPopover(null)}>
                <div className="space-y-3">
                  <div className="space-y-0.5">
                    <button
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-300 transition hover:bg-white/[0.04] hover:text-white"
                      onClick={() => exportMembers("view")}
                      type="button"
                    >
                      <Download size={14} aria-hidden />
                      Export current view
                    </button>
                    <button
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-300 transition hover:bg-white/[0.04] hover:text-white"
                      onClick={() => exportMembers("all")}
                      type="button"
                    >
                      <Download size={14} aria-hidden />
                      Export all members
                    </button>
                  </div>
                  <div>
                    <p className="mb-1.5 text-[0.65rem] font-medium uppercase tracking-[0.12em] text-zinc-500">
                      Format
                    </p>
                    <p className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-2 text-sm text-zinc-300">
                      CSV
                    </p>
                  </div>
                </div>
              </PopoverShell>
            ) : null}

            {openPopover === "more" ? (
              <PopoverShell title="More" onClose={() => setOpenPopover(null)} className="md:w-56">
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-300 transition hover:bg-white/[0.04] hover:text-white"
                  onClick={() => {
                    refreshMembers();
                    setOpenPopover(null);
                  }}
                  type="button"
                >
                  <RefreshCw size={14} aria-hidden />
                  Refresh
                </button>
                <button
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-zinc-300 transition hover:bg-white/[0.04] hover:text-white disabled:opacity-50"
                  disabled={provisioning}
                  onClick={() => void createLeadershipAccounts()}
                  type="button"
                >
                  <Plus size={14} aria-hidden />
                  Add leadership accounts
                </button>
              </PopoverShell>
            ) : null}
          </div>
        </div>

        {chips.length > 0 && selectedCount === 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {chips.map((chip) => (
              <button
                className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[0.65rem] font-medium text-zinc-300 transition hover:border-white/25 hover:text-white"
                key={chip.key}
                onClick={() =>
                  setFilters((current) => {
                    const next = {
                      ...current,
                      [chip.key]: defaultMemberFilters[chip.key],
                    };
                    setQuickView("all");
                    return next;
                  })
                }
                type="button"
              >
                {chip.label.replace(/^(Plan|Account|Credentials|Role):\s*/i, "")}
                <X size={11} aria-hidden />
              </button>
            ))}
            <button
              className="ml-1 text-[0.65rem] font-medium text-zinc-500 transition hover:text-[#FF1010]"
              onClick={clearFilterChipsOnly}
              type="button"
            >
              Clear all
            </button>
          </div>
        ) : null}

        {selectedCount > 0 ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.35)]">
            <p className="text-sm font-medium text-white">
              {selectedCount} selected
            </p>
            <button
              className="text-xs font-medium text-zinc-500 transition hover:text-white"
              onClick={clearSelection}
              type="button"
            >
              Clear
            </button>
            <div className="mx-1 hidden h-4 w-px bg-white/10 sm:block" aria-hidden />
            <button
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-white/12 px-3 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-200 transition hover:border-white/25 hover:text-white"
              onClick={() => exportMembers("selected")}
              type="button"
            >
              <Download size={14} aria-hidden />
              Export
            </button>
          </div>
        ) : null}

        {provisionStatus ? <p className="text-sm text-zinc-400">{provisionStatus}</p> : null}

        {proLoadError ? (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-3 text-sm text-amber-50">
            <p className="font-semibold">Unable to load membership data.</p>
            <p className="mt-1 text-amber-50/70">{proLoadError}</p>
            <button
              className="mt-2 rounded-lg border border-amber-300/25 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-amber-50"
              onClick={refreshMembers}
              type="button"
            >
              Retry Pro data
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-red-500/25 bg-red-500/[0.08] px-4 py-5 text-sm text-red-100">
          <p className="font-semibold">Unable to load members.</p>
          <p className="mt-1 text-red-100/70">Please try again.</p>
          <button
            className="mt-3 rounded-lg border border-red-300/25 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-red-50"
            onClick={refreshMembers}
            type="button"
          >
            Try again
          </button>
        </div>
      ) : !loaded ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, index) => (
            <div className="h-14 animate-pulse rounded-xl border border-white/5 bg-white/[0.03]" key={index} />
          ))}
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="rounded-xl border border-white/10 px-5 py-12 text-center">
          <p className="text-lg font-semibold text-white">No users found</p>
          <p className="mt-1 text-sm text-zinc-500">Try adjusting your filters or search.</p>
          <button
            className="mt-4 rounded-lg border border-white/12 px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-300"
            onClick={clearFilters}
            type="button"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2 sm:p-3">
          <div className="mb-1 px-1">
            <p className="text-sm text-zinc-500">
              {filteredMembers.length} of {allMembers.length} users
            </p>
          </div>

          {isDesktop === null ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, index) => (
                <div className="h-14 animate-pulse rounded-xl border border-white/5 bg-white/[0.03]" key={index} />
              ))}
            </div>
          ) : !isDesktop ? (
          <div className="space-y-2">
            {filteredMembers.map((member) => (
              <article className="rounded-xl border border-white/10 bg-black/30 p-3" key={member.userId}>
                <div className="flex items-start gap-3">
                  <button className="min-w-0 flex-1 text-left" onClick={() => openDrawer(member)} type="button">
                    <p className="font-medium text-white">
                      {member.firstName !== "—" ? member.firstName : "—"}{" "}
                      <span className="text-zinc-300">
                        {member.lastName !== "—" ? member.lastName : ""}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {member.username !== "—" ? `@${member.username}` : "—"}
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <UserTypeCell member={member} />
                      <MembershipCell member={member} />
                    </div>
                  </button>
                  {isUnclaimedFighterRow(member) ? (

                    <Link

                      className="inline-flex min-h-8 items-center rounded-lg border border-[#FF1010]/35 px-2.5 text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-[#ff8080] transition hover:bg-[#FF1010]/10 hover:text-white"

                      href="/profile?tab=latayanology"

                      title={member.fighterRecord?.hasEmail ? "Email on file — send a claim invite" : "Add an email, then send a claim invite"}

                    >

                      Invite

                    </Link>

                  ) : (
<RowActions
                    member={member}
                    mobile
                    onClose={() => setMenuUserId(null)}
                    onDelete={() => openConfirm(member, "delete")}
                    onEdit={() => openProfile(member, "edit")}
                    onPro={() => openProfile(member, "pro")}
                    onReset={() => openConfirm(member, "reset")}
                    onTags={() => openProfile(member, "tags")}
                    onToggle={() => setMenuUserId((current) => (current === member.userId ? null : member.userId))}
                    onView={() => openDrawer(member)}
                    open={menuUserId === member.userId}
                  />

                  )}
                </div>
              </article>
            ))}
          </div>
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-white/10">
                  <th className="w-10 px-2 py-2.5">
                    <input
                      aria-label="Select all visible members"
                      checked={allVisibleSelected}
                      className="h-4 w-4 rounded border-white/20 bg-transparent accent-[#FF1010]"
                      onChange={toggleSelectAllVisible}
                      ref={(el) => {
                        if (el) el.indeterminate = someVisibleSelected;
                      }}
                      type="checkbox"
                    />
                  </th>
                  {(
                    [
                      { label: "First Name", column: "firstName" },
                      { label: "Last Name", column: "lastName" },
                      { label: "Username", column: "username" },
                      { label: "User type", column: "account" },
                      { label: "Membership", column: "plan" },
                      { label: "Roles", column: "roles" },
                      { label: "Joined", column: "joined" },
                    ] as const
                  ).map((header) => (
                    <SortableColumnHeader
                      column={header.column}
                      key={header.column}
                      label={header.label}
                      onSort={applySortColumn}
                      sort={sort}
                    />
                  ))}
                  <th className="px-3 py-2.5 text-right text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                    <span className="sr-only">Actions</span>
                    <MoreHorizontal size={14} className="ml-auto text-zinc-600" aria-hidden />
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((member) => (
                  <tr
                    className="border-b border-white/5 transition hover:bg-white/[0.02]"
                    key={member.userId}
                  >
                    <td className="px-2 py-2" onClick={(event) => event.stopPropagation()}>
                      <input
                        aria-label={`Select ${memberDisplayName(member)}`}
                        checked={selectedUserIds.has(member.userId)}
                        className="h-4 w-4 rounded border-white/20 bg-transparent accent-[#FF1010]"
                        onChange={() => toggleMemberSelected(member.userId)}
                        type="checkbox"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <button
                        className="text-left font-medium text-white transition hover:text-[#FF1010]"
                        onClick={() => openDrawer(member)}
                        type="button"
                      >
                        {member.firstName !== "—" ? member.firstName : "—"}
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <button
                        className="text-left font-medium text-zinc-200 transition hover:text-white"
                        onClick={() => openDrawer(member)}
                        type="button"
                      >
                        {member.lastName !== "—" ? member.lastName : "—"}
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <button
                        className="text-left text-sm text-zinc-400 transition hover:text-zinc-200"
                        onClick={() => openDrawer(member)}
                        type="button"
                      >
                        {member.username !== "—" ? `@${member.username}` : "—"}
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <UserTypeCell member={member} />
                    </td>
                    <td className="px-3 py-2">
                      <MembershipCell member={member} />
                    </td>
                    <td className="px-3 py-2">
                      <RolesCell member={member} />
                    </td>
                    <td className="px-3 py-3 text-xs text-zinc-500">{member.memberSince}</td>
                    <td className="px-3 py-3 text-right" onClick={(event) => event.stopPropagation()}>
                      <div className="inline-flex justify-end">
                        {isUnclaimedFighterRow(member) ? (

                          <Link

                            className="inline-flex min-h-8 items-center rounded-lg border border-[#FF1010]/35 px-2.5 text-[0.6rem] font-semibold uppercase tracking-[0.12em] text-[#ff8080] transition hover:bg-[#FF1010]/10 hover:text-white"

                            href="/profile?tab=latayanology"

                            title={member.fighterRecord?.hasEmail ? "Email on file — send a claim invite" : "Add an email, then send a claim invite"}

                          >

                            Invite

                          </Link>

                        ) : (
<RowActions
                          member={member}
                          mobile={false}
                          onClose={() => setMenuUserId(null)}
                          onDelete={() => openConfirm(member, "delete")}
                          onEdit={() => openProfile(member, "edit")}
                          onPro={() => openProfile(member, "pro")}
                          onReset={() => openConfirm(member, "reset")}
                          onTags={() => openProfile(member, "tags")}
                          onToggle={() =>
                            setMenuUserId((current) => (current === member.userId ? null : member.userId))
                          }
                          onView={() => openDrawer(member)}
                          open={menuUserId === member.userId}
                        />

                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}

      <AdminMemberDetailDrawer
        member={drawerMember}
        mode={profileMode}
        onClose={closeDrawer}
        onDelete={() => {
          if (drawerMember) openConfirm(drawerMember, "delete");
        }}
        onModeChange={setProfileMode}
        onReset={() => {
          if (drawerMember) openConfirm(drawerMember, "reset");
        }}
        onSaved={() => {
          refreshMembers();
        }}
        open={drawerOpen}
      />

      <AdminMemberConfirmDialog
        member={confirmMode ? drawerMember : null}
        mode={confirmMode}
        onClose={() => setConfirmMode(null)}
        onDeleted={() => {
          closeDrawer();
          refreshMembers();
        }}
        onSaved={() => {
          refreshMembers();
        }}
      />
    </div>
  );
}

/** Unclaimed fighter records are listed with the users; this nudges staff to invite them. */
function FighterRecordsNotice({ unclaimed, withEmail }: { unclaimed: number; withEmail: number }) {
  if (unclaimed === 0) return null;

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-[0.8rem] text-zinc-300 sm:flex-row sm:items-center sm:justify-between">
      <p>
        <span className="font-semibold text-white">{`${unclaimed} unclaimed fighter records`}</span>
        {` are listed below until they log in${withEmail > 0 ? ` · ${withEmail} have an email ready for a claim invite` : ""}.`}
      </p>
      <Link
        className="shrink-0 text-xs font-semibold uppercase tracking-[0.12em] text-[#FF1010] hover:text-[#ff4a4a]"
        href="/profile?tab=latayanology"
      >
        Send claim emails
      </Link>
    </div>
  );
}
