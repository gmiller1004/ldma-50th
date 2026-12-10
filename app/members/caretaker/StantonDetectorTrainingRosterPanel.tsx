"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, Loader2, Users } from "lucide-react";
import type { StantonDetectorTrainingSession } from "@/lib/stanton-detector-training";

type StaffRegistration = {
  id: string;
  memberContactId: string;
  memberNumber: string | null;
  memberName: string | null;
  memberEmail: string | null;
  status: "registered" | "waitlist";
  waitlistPosition: number | null;
  plusOne: boolean;
  coveringStayStatus: string | null;
  coveringCheckIn: string | null;
  coveringCheckOut: string | null;
  coveringSiteName: string | null;
  coveringInvoiceNumber?: string | null;
  coveringGuestPhone?: string | null;
  createdAt: string;
};

type UnsyncedStayCandidate = {
  id: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
  invoiceNumber: string | null;
  displayName: string;
  siteName: string | null;
  reservationType: string;
  memberNumber: string | null;
};

type NearMissStay = {
  id: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
  invoiceNumber: string | null;
  siteName: string | null;
};

type RosterPayload = {
  session: StantonDetectorTrainingSession;
  sessions: StantonDetectorTrainingSession[];
  registeredCount: number;
  registeredPeople?: number;
  plusOneCount?: number;
  waitlistCount: number;
  spotsRemaining: number;
  registrations: StaffRegistration[];
};

function stayLabel(r: StaffRegistration): string {
  const site = r.coveringSiteName?.replace(/\s*—\s*/, " · ") ?? null;
  const dates =
    r.coveringCheckIn && r.coveringCheckOut
      ? `${r.coveringCheckIn} → ${r.coveringCheckOut}`
      : null;
  const status = r.coveringStayStatus ? r.coveringStayStatus.replace(/_/g, " ") : null;
  return [site, dates, status].filter(Boolean).join(" · ");
}

export function StantonDetectorTrainingRosterPanel() {
  const [open, setOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [sessionId, setSessionId] = useState("");
  const [sessions, setSessions] = useState<StantonDetectorTrainingSession[]>([]);
  const [session, setSession] = useState<StantonDetectorTrainingSession | null>(null);
  const [registrations, setRegistrations] = useState<StaffRegistration[]>([]);
  const [registeredCount, setRegisteredCount] = useState(0);
  const [registeredPeople, setRegisteredPeople] = useState(0);
  const [plusOneCount, setPlusOneCount] = useState(0);
  const [waitlistCount, setWaitlistCount] = useState(0);
  const [spotsRemaining, setSpotsRemaining] = useState(0);
  const [memberNumber, setMemberNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [unsyncedCandidates, setUnsyncedCandidates] = useState<UnsyncedStayCandidate[]>([]);
  const [nearMissStays, setNearMissStays] = useState<NearMissStay[]>([]);
  const [pendingMemberName, setPendingMemberName] = useState<string | null>(null);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [plusOneBusyId, setPlusOneBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const latestLoad = useRef(0);

  const applyPayload = useCallback((data: RosterPayload) => {
    setSession(data.session);
    setSessionId(data.session.id);
    setSessions(data.sessions);
    setRegistrations(
      (data.registrations ?? []).map((r) => ({
        ...r,
        plusOne: r.plusOne === true,
      }))
    );
    setRegisteredCount(data.registeredCount);
    setRegisteredPeople(
      typeof data.registeredPeople === "number" ? data.registeredPeople : data.registeredCount
    );
    setPlusOneCount(typeof data.plusOneCount === "number" ? data.plusOneCount : 0);
    setWaitlistCount(data.waitlistCount);
    setSpotsRemaining(data.spotsRemaining);
  }, []);

  const loadRoster = useCallback(
    async (id?: string) => {
      const loadId = ++latestLoad.current;
      setLoading(true);
      setError(null);
      try {
        const qs = id ? `?sessionId=${encodeURIComponent(id)}` : "";
        const res = await fetch(`/api/members/caretaker/stanton-detector-training${qs}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (loadId !== latestLoad.current) return;
        if (!res.ok) {
          setError(data.error ?? "Could not load training roster");
          return;
        }
        applyPayload(data as RosterPayload);
      } catch {
        if (loadId === latestLoad.current) setError("Could not load training roster");
      } finally {
        if (loadId === latestLoad.current) setLoading(false);
      }
    },
    [applyPayload]
  );

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

  async function exportCsv() {
    if (!sessionId) {
      setExportError("Pick a session first");
      return;
    }
    setExporting(true);
    setExportError(null);
    try {
      const params = new URLSearchParams({ sessionId, format: "csv" });
      const res = await fetch(`/api/members/caretaker/stanton-detector-training?${params}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(typeof j.error === "string" ? j.error : "Download failed");
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition");
      const match = cd?.match(/filename="([^"]+)"/);
      const filename = match?.[1] ?? `stanton-detector-training-${sessionId}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Download failed");
    } finally {
      setExporting(false);
    }
  }

  function clearMatchHelpers() {
    setUnsyncedCandidates([]);
    setNearMissStays([]);
    setPendingMemberName(null);
  }

  async function addByMemberNumber() {
    const num = memberNumber.trim();
    if (!/^\d{4,}$/.test(num)) {
      setError("Enter a member number");
      return;
    }
    if (!sessionId) {
      setError("Pick a session first");
      return;
    }
    if (session?.status !== "announced") {
      setError("That session is not open for signup yet");
      return;
    }

    setAdding(true);
    setError(null);
    setSuccess(null);
    clearMatchHelpers();
    try {
      const res = await fetch("/api/members/caretaker/stanton-detector-training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", sessionId, memberNumber: num }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not add member");
        setPendingMemberName(typeof data.memberName === "string" ? data.memberName : null);
        setUnsyncedCandidates(
          Array.isArray(data.unsyncedCandidates) ? (data.unsyncedCandidates as UnsyncedStayCandidate[]) : []
        );
        setNearMissStays(Array.isArray(data.nearMissStays) ? (data.nearMissStays as NearMissStay[]) : []);
        return;
      }
      applyPayload(data as RosterPayload);
      setMemberNumber("");
      clearMatchHelpers();
      const seat =
        data.status === "waitlist"
          ? `waitlist #${data.waitlistPosition ?? "?"}`
          : "a registered seat";
      setSuccess(`Added ${data.memberName ?? "member"} (#${data.memberNumber ?? num}) — ${seat}.`);
    } catch {
      setError("Could not add member");
    } finally {
      setAdding(false);
    }
  }

  async function setPlusOne(registrationId: string, plusOne: boolean) {
    if (!sessionId) return;
    setPlusOneBusyId(registrationId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/members/caretaker/stanton-detector-training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "set_plus_one",
          sessionId,
          registrationId,
          plusOne,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not update plus-one");
        return;
      }
      applyPayload(data as RosterPayload);
      setSuccess(plusOne ? "Plus-one added (counts as a seat)." : "Plus-one removed.");
    } catch {
      setError("Could not update plus-one");
    } finally {
      setPlusOneBusyId(null);
    }
  }

  async function linkAndAdd(reservationId: string) {
    const num = memberNumber.trim();
    if (!/^\d{4,}$/.test(num) || !sessionId) return;
    setLinkingId(reservationId);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/members/caretaker/stanton-detector-training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_with_reservation",
          sessionId,
          memberNumber: num,
          reservationId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not link stay and add member");
        return;
      }
      applyPayload(data as RosterPayload);
      setMemberNumber("");
      clearMatchHelpers();
      const seat =
        data.status === "waitlist"
          ? `waitlist #${data.waitlistPosition ?? "?"}`
          : "a registered seat";
      setSuccess(
        `Linked stay + added ${data.memberName ?? "member"} (#${data.memberNumber ?? num}) — ${seat}.`
      );
    } catch {
      setError("Could not link stay and add member");
    } finally {
      setLinkingId(null);
    }
  }

  const registered = registrations.filter((r) => r.status === "registered");
  const waitlist = registrations.filter((r) => r.status === "waitlist");
  const canAdd = session?.status === "announced";

  return (
    <section className="rounded-lg border border-[#d4af37]/25 bg-[#0f0a06]/40 p-4 space-y-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-start justify-between gap-3 text-left"
      >
        <div>
          <h2 className="text-sm font-medium text-[#f0d48f] flex items-center gap-2">
            <Users className="w-4 h-4 text-[#d4af37]" aria-hidden />
            Detector training roster
          </h2>
          <p className="text-xs text-[#e8e0d5]/55 mt-1">
            Kevin Hoagland sessions at Stanton. {registeredCount}/{session?.capacity ?? 25} seats
            {plusOneCount > 0
              ? ` (${registeredPeople} people · ${plusOneCount} plus-one${plusOneCount === 1 ? "" : "s"})`
              : ""}
            {waitlistCount > 0 ? ` · ${waitlistCount} waitlist` : ""}
            {spotsRemaining > 0 ? ` · ${spotsRemaining} open` : registeredCount > 0 ? " · full" : ""}.
          </p>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 shrink-0 text-[#d4af37] mt-0.5" aria-hidden />
        ) : (
          <ChevronDown className="w-4 h-4 shrink-0 text-[#d4af37] mt-0.5" aria-hidden />
        )}
      </button>

      {open ? (
        <div className="space-y-4 pt-1">
          <div className="flex flex-wrap gap-2 items-end">
            <div className="min-w-[220px] flex-1">
              <label className="text-[#e8e0d5]/80 text-xs block mb-1">Session</label>
              <select
                value={sessionId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSessionId(id);
                  setSession(sessions.find((s) => s.id === id) ?? null);
                  setSuccess(null);
                  setExportError(null);
                  clearMatchHelpers();
                  void loadRoster(id);
                }}
                disabled={adding || linkingId !== null || plusOneBusyId !== null}
                className="w-full px-3 py-2 bg-[#0f0a06] border border-[#d4af37]/30 rounded text-[#e8e0d5] text-sm"
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                    {s.status === "coming_soon" ? " (coming soon)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => void loadRoster(sessionId)}
              disabled={loading}
              className="px-3 py-2 text-xs font-medium rounded border border-[#d4af37]/35 text-[#f0d48f] hover:bg-[#d4af37]/10 disabled:opacity-50"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={() => void exportCsv()}
              disabled={exporting || loading || !sessionId}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded border border-[#d4af37]/35 text-[#f0d48f] hover:bg-[#d4af37]/10 disabled:opacity-50"
            >
              {exporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden />
              )}
              Export CSV
            </button>
          </div>
          {exportError ? <p className="text-sm text-red-300">{exportError}</p> : null}

          <div className="flex flex-wrap gap-2 items-end">
            <div className="min-w-[160px] flex-1">
              <label className="text-[#e8e0d5]/80 text-xs block mb-1">Add by member number</label>
              <input
                type="text"
                inputMode="numeric"
                value={memberNumber}
                onChange={(e) => {
                  setMemberNumber(e.target.value);
                  clearMatchHelpers();
                  setError(null);
                  setSuccess(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void addByMemberNumber();
                  }
                }}
                placeholder="e.g. 2871588"
                disabled={!canAdd || adding || linkingId !== null}
                className="w-full px-3 py-2 bg-[#0f0a06] border border-[#d4af37]/30 rounded text-[#e8e0d5] text-sm disabled:opacity-50"
              />
            </div>
            <button
              type="button"
              disabled={!canAdd || adding || linkingId !== null || !memberNumber.trim()}
              onClick={() => void addByMemberNumber()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#d4af37] text-[#1a120b] text-sm font-semibold rounded hover:bg-[#f0d48f] disabled:opacity-50"
            >
              {adding ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : null}
              Add to list
            </button>
          </div>
          {!canAdd ? (
            <p className="text-xs text-amber-200/80">
              This date isn&apos;t open for signup yet. Pick an announced session to add people.
            </p>
          ) : (
            <p className="text-xs text-[#e8e0d5]/50">
              Member must have a Stanton stay covering both nights (checked in or reserved). If their
              stay isn&apos;t linked to Salesforce, you&apos;ll get name matches to sync and add.
            </p>
          )}

          {error ? <p className="text-sm text-red-300">{error}</p> : null}
          {success ? <p className="text-sm text-emerald-300/90">{success}</p> : null}

          {nearMissStays.length > 0 ? (
            <div className="rounded border border-amber-500/35 bg-amber-950/20 p-3 space-y-2">
              <p className="text-xs font-medium text-amber-100">
                Stay on file — dates don&apos;t cover this session
              </p>
              <ul className="space-y-1.5">
                {nearMissStays.map((s) => (
                  <li key={s.id} className="text-xs text-[#e8e0d5]/80">
                    {[
                      s.invoiceNumber,
                      s.siteName?.replace(/\s*—\s*/, " · "),
                      `${s.checkInDate} → ${s.checkOutDate}`,
                      s.status.replace(/_/g, " "),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-amber-200/70">
                Extend checkout to {session?.checkOutOnOrAfter ?? "the morning after training"}, then
                add again.
              </p>
            </div>
          ) : null}

          {unsyncedCandidates.length > 0 ? (
            <div className="rounded border border-[#d4af37]/35 bg-[#0f0a06]/70 p-3 space-y-2">
              <p className="text-xs font-medium text-[#f0d48f]">
                Possible unsynced stays
                {pendingMemberName ? ` for ${pendingMemberName}` : ""} — pick one to link & add
              </p>
              <ul className="space-y-2">
                {unsyncedCandidates.map((c) => (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#d4af37]/20 bg-[#1a120b]/60 px-3 py-2"
                  >
                    <div className="text-xs text-[#e8e0d5] min-w-0">
                      <p className="font-medium text-[#f0d48f]">
                        {c.displayName}
                        {c.invoiceNumber ? (
                          <span className="text-[#e8e0d5]/55 font-normal"> · {c.invoiceNumber}</span>
                        ) : null}
                      </p>
                      <p className="text-[#e8e0d5]/55 mt-0.5">
                        {[
                          c.siteName?.replace(/\s*—\s*/, " · "),
                          `${c.checkInDate} → ${c.checkOutDate}`,
                          c.status.replace(/_/g, " "),
                          c.reservationType === "guest" ? "guest stay" : "unlinked member stay",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={linkingId !== null || adding}
                      onClick={() => void linkAndAdd(c.id)}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#d4af37] text-[#1a120b] text-xs font-semibold rounded hover:bg-[#f0d48f] disabled:opacity-50"
                    >
                      {linkingId === c.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                      ) : null}
                      Link & add
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center gap-2 text-sm text-[#e8e0d5]/60 py-4">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
              Loading roster…
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4af37] mb-2">
                  Registered ({registered.length}
                  {plusOneCount > 0 ? ` · ${registeredCount} seats` : ""})
                </h3>
                {registered.length === 0 ? (
                  <p className="text-sm text-[#e8e0d5]/50">No one registered yet.</p>
                ) : (
                  <ul className="divide-y divide-[#d4af37]/15 rounded border border-[#d4af37]/20 overflow-hidden">
                    {registered.map((r, i) => {
                      const plusOneBlocked =
                        !r.plusOne && spotsRemaining < 1 && plusOneBusyId !== r.id;
                      return (
                        <li
                          key={r.id}
                          className="px-3 py-2.5 bg-[#0f0a06]/50 text-sm text-[#e8e0d5]"
                        >
                          <div className="flex flex-wrap justify-between gap-2 items-start">
                            <span className="font-medium text-[#f0d48f]">
                              {i + 1}. {r.memberName ?? "Member"}
                              {r.memberNumber ? (
                                <span className="text-[#e8e0d5]/55 font-normal">
                                  {" "}
                                  #{r.memberNumber}
                                </span>
                              ) : null}
                            </span>
                            <div className="flex flex-wrap items-center gap-3">
                              {r.memberEmail ? (
                                <a
                                  href={`mailto:${r.memberEmail}`}
                                  className="text-xs text-[#d4af37] hover:underline"
                                >
                                  {r.memberEmail}
                                </a>
                              ) : null}
                              <label
                                className={`inline-flex items-center gap-1.5 text-xs cursor-pointer ${
                                  plusOneBlocked ? "text-[#e8e0d5]/40" : "text-[#e8e0d5]/80"
                                }`}
                                title={
                                  plusOneBlocked
                                    ? "No seats left for a plus-one"
                                    : "Guest counts toward the 25-seat cap"
                                }
                              >
                                {plusOneBusyId === r.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#d4af37]" />
                                ) : (
                                  <input
                                    type="checkbox"
                                    checked={r.plusOne}
                                    disabled={
                                      plusOneBusyId !== null ||
                                      linkingId !== null ||
                                      adding ||
                                      plusOneBlocked
                                    }
                                    onChange={(e) => void setPlusOne(r.id, e.target.checked)}
                                    className="rounded border-[#d4af37]/40"
                                  />
                                )}
                                Plus-one
                              </label>
                            </div>
                          </div>
                          <p className="text-xs text-[#e8e0d5]/55 mt-0.5">
                            {stayLabel(r) || "Stay linked"}
                            {r.plusOne ? " · +1 guest seat" : ""}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {waitlist.length > 0 ? (
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300/90 mb-2">
                    Waitlist ({waitlist.length})
                  </h3>
                  <ul className="divide-y divide-[#d4af37]/15 rounded border border-amber-500/25 overflow-hidden">
                    {waitlist.map((r) => (
                      <li
                        key={r.id}
                        className="px-3 py-2.5 bg-amber-950/15 text-sm text-[#e8e0d5]"
                      >
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-medium text-amber-100">
                            #{r.waitlistPosition ?? "?"} {r.memberName ?? "Member"}
                            {r.memberNumber ? (
                              <span className="text-[#e8e0d5]/55 font-normal"> #{r.memberNumber}</span>
                            ) : null}
                          </span>
                        </div>
                        <p className="text-xs text-[#e8e0d5]/55 mt-0.5">{stayLabel(r) || "Stay linked"}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
