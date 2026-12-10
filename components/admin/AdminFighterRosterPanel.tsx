"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adminFetch } from "@/lib/auth/admin-fetch";

type RosterRow = {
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
};

type Filter = "all" | "not_invited" | "invited" | "claimed" | "no_email";

const STATUS_LABEL: Record<RosterRow["inviteStatus"], string> = {
  not_invited: "Not invited",
  invited: "Invited",
  expired: "Invite expired",
  accepted: "Accepted",
  claimed: "Claimed",
};

const STATUS_CLASS: Record<RosterRow["inviteStatus"], string> = {
  not_invited: "border-white/10 text-zinc-300",
  invited: "border-sky-400/30 text-sky-200",
  expired: "border-amber-400/30 text-amber-200",
  accepted: "border-emerald-400/30 text-emerald-200",
  claimed: "border-emerald-400/30 text-emerald-200",
};

const fieldClassName =
  "w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white outline-none ring-[#FF1010]/30 placeholder:text-zinc-500 focus:ring-2";

/**
 * Every imported fighter with their private registration email and claim
 * status. The admin sends each one a claim email by hand.
 */
export function AdminFighterRosterPanel() {
  const [roster, setRoster] = useState<RosterRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busyId, setBusyId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const refresh = useCallback(() => {
    void adminFetch("/api/admin/fighter-claim-invites?view=roster")
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as { error?: string; roster?: RosterRow[] } | null;
        if (!response.ok) throw new Error(payload?.error || "Unable to load fighters.");
        setRoster(payload?.roster ?? []);
        setError("");
      })
      .catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Unable to load fighters."))
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const counts = useMemo(
    () => ({
      all: roster.length,
      not_invited: roster.filter((row) => row.inviteStatus === "not_invited" || row.inviteStatus === "expired").length,
      invited: roster.filter((row) => row.inviteStatus === "invited").length,
      claimed: roster.filter((row) => row.inviteStatus === "claimed" || row.inviteStatus === "accepted").length,
      no_email: roster.filter((row) => !row.email).length,
    }),
    [roster],
  );

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    return roster.filter((row) => {
      if (filter === "not_invited" && row.inviteStatus !== "not_invited" && row.inviteStatus !== "expired") return false;
      if (filter === "invited" && row.inviteStatus !== "invited") return false;
      if (filter === "claimed" && row.inviteStatus !== "claimed" && row.inviteStatus !== "accepted") return false;
      if (filter === "no_email" && row.email) return false;
      if (!term) return true;
      return [row.displayName, row.nickname, row.gym, row.email].some((value) => value.toLowerCase().includes(term));
    });
  }, [roster, query, filter]);

  function emailFor(row: RosterRow) {
    return (drafts[row.id] ?? row.email).trim();
  }

  async function sendClaimEmail(row: RosterRow) {
    const email = emailFor(row);
    if (!email) {
      setError(`Add an email for ${row.displayName} first.`);
      return;
    }
    const again = row.inviteStatus === "invited" || row.inviteStatus === "expired";
    if (
      !window.confirm(
        `${again ? "Resend" : "Send"} the Juego Todo claim email for ${row.displayName} to ${email}?` +
          (row.isMinor ? "\n\nThis fighter is a minor: send it to the parent/guardian's email." : ""),
      )
    ) {
      return;
    }
    setBusyId(row.id);
    setStatus("");
    setError("");
    const response = await adminFetch("/api/admin/fighter-claim-invites", {
      method: "POST",
      body: JSON.stringify({ action: "create", fighterId: row.id, email }),
    });
    const payload = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    setBusyId("");
    if (!response.ok) {
      setError(payload?.error || "Unable to send the claim email.");
      return;
    }
    setStatus(payload?.message || `Claim email sent to ${email}.`);
    setDrafts((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    refresh();
  }

  async function saveEmail(row: RosterRow) {
    const email = emailFor(row);
    setBusyId(row.id);
    setStatus("");
    setError("");
    const response = await adminFetch("/api/admin/fighter-claim-invites", {
      method: "POST",
      body: JSON.stringify({ action: "save_email", fighterId: row.id, email }),
    });
    const payload = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
    setBusyId("");
    if (!response.ok) {
      setError(payload?.error || "Unable to save the email.");
      return;
    }
    setStatus(payload?.message || "Email saved.");
    setDrafts((current) => {
      const next = { ...current };
      delete next[row.id];
      return next;
    });
    refresh();
  }

  const filters: Array<[Filter, string]> = [
    ["all", "All"],
    ["not_invited", "Not invited"],
    ["invited", "Invited"],
    ["claimed", "Claimed"],
    ["no_email", "No email"],
  ];

  return (
    <section className="space-y-3 rounded-[1.5rem] border border-white/10 bg-white/[0.02] p-4">
      <div>
        <h3 className="text-sm font-black uppercase tracking-[0.16em] text-white">Fighter roster · claim emails</h3>
        <p className="mt-2 text-sm text-zinc-400">
          Every Latayanology fighter. Emails come from the registration import and are only visible to admins. Press
          &ldquo;Send claim email&rdquo; to create their login and email them a link to claim their profile on Juego Todo.
        </p>
      </div>

      {error ? (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-100">{error}</div>
      ) : null}
      {status ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">
          {status}
        </div>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          className={fieldClassName}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, gym or email..."
          value={query}
        />
        <div className="flex flex-wrap gap-1.5">
          {filters.map(([key, label]) => (
            <button
              className={`rounded-full border px-3 py-1.5 text-[0.58rem] font-black uppercase tracking-[0.12em] ${
                filter === key ? "border-[#FF1010] bg-[#FF1010]/15 text-white" : "border-white/10 text-zinc-400"
              }`}
              key={key}
              onClick={() => setFilter(key)}
              type="button"
            >
              {label} {counts[key]}
            </button>
          ))}
        </div>
      </div>

      {!loaded ? <p className="text-sm text-zinc-400">Loading fighters...</p> : null}
      {loaded && roster.length === 0 ? (
        <p className="text-sm text-zinc-400">No fighters yet. Import the registration roster and fight cards first.</p>
      ) : null}

      <ul className="max-h-[36rem] space-y-2 overflow-y-auto pr-1">
        {visible.map((row) => {
          const email = emailFor(row);
          const dirty = drafts[row.id] !== undefined && drafts[row.id].trim() !== row.email;
          const done = row.inviteStatus === "claimed" || row.inviteStatus === "accepted";
          return (
            <li className="rounded-[1.1rem] border border-white/10 bg-black/30 p-3" key={row.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <a
                    className="font-semibold text-white hover:underline"
                    href={`/latayanology/fighters/${row.slug}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {row.displayName}
                  </a>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {row.nickname ? `“${row.nickname}” · ` : ""}
                    {row.gym || "Independent"}
                    {row.isMinor ? " · minor (send to guardian)" : ""}
                    {row.lastInvitedAt ? ` · last sent ${new Date(row.lastInvitedAt).toLocaleDateString()}` : ""}
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-1 text-[0.55rem] font-black uppercase tracking-[0.12em] ${STATUS_CLASS[row.inviteStatus]}`}
                >
                  {STATUS_LABEL[row.inviteStatus]}
                </span>
              </div>
              {done ? null : (
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <input
                    className={fieldClassName}
                    onChange={(event) => setDrafts((current) => ({ ...current, [row.id]: event.target.value }))}
                    placeholder={row.isMinor ? "Guardian email" : "Fighter email"}
                    type="email"
                    value={drafts[row.id] ?? row.email}
                  />
                  {dirty ? (
                    <button
                      className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full border border-white/10 px-4 text-[0.6rem] font-black uppercase tracking-[0.12em] text-zinc-300 disabled:opacity-60"
                      disabled={busyId === row.id || !email}
                      onClick={() => void saveEmail(row)}
                      type="button"
                    >
                      Save
                    </button>
                  ) : null}
                  <button
                    className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full bg-[#FF1010] px-4 text-[0.6rem] font-black uppercase tracking-[0.12em] text-white disabled:opacity-60"
                    disabled={busyId === row.id || !email}
                    onClick={() => void sendClaimEmail(row)}
                    type="button"
                  >
                    {busyId === row.id
                      ? "Sending..."
                      : row.inviteStatus === "invited" || row.inviteStatus === "expired"
                        ? "Resend claim email"
                        : "Send claim email"}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
