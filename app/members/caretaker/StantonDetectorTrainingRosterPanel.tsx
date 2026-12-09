"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Users } from "lucide-react";
import type { StantonDetectorTrainingSession } from "@/lib/stanton-detector-training";

type StaffRegistration = {
  id: string;
  memberContactId: string;
  memberNumber: string | null;
  memberName: string | null;
  memberEmail: string | null;
  status: "registered" | "waitlist";
  waitlistPosition: number | null;
  coveringStayStatus: string | null;
  coveringCheckIn: string | null;
  coveringCheckOut: string | null;
  coveringSiteName: string | null;
  createdAt: string;
};

type RosterPayload = {
  session: StantonDetectorTrainingSession;
  sessions: StantonDetectorTrainingSession[];
  registeredCount: number;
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
  const [waitlistCount, setWaitlistCount] = useState(0);
  const [spotsRemaining, setSpotsRemaining] = useState(0);
  const [memberNumber, setMemberNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const applyPayload = useCallback((data: RosterPayload) => {
    setSession(data.session);
    setSessionId(data.session.id);
    setSessions(data.sessions);
    setRegistrations(data.registrations);
    setRegisteredCount(data.registeredCount);
    setWaitlistCount(data.waitlistCount);
    setSpotsRemaining(data.spotsRemaining);
  }, []);

  const loadRoster = useCallback(
    async (id?: string) => {
      setLoading(true);
      setError(null);
      try {
        const qs = id ? `?sessionId=${encodeURIComponent(id)}` : "";
        const res = await fetch(`/api/members/caretaker/stanton-detector-training${qs}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Could not load training roster");
          return;
        }
        applyPayload(data as RosterPayload);
      } catch {
        setError("Could not load training roster");
      } finally {
        setLoading(false);
      }
    },
    [applyPayload]
  );

  useEffect(() => {
    void loadRoster();
  }, [loadRoster]);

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
    try {
      const res = await fetch("/api/members/caretaker/stanton-detector-training", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add", sessionId, memberNumber: num }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not add member");
        return;
      }
      applyPayload(data as RosterPayload);
      setMemberNumber("");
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
                  void loadRoster(id);
                }}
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
          </div>

          <div className="flex flex-wrap gap-2 items-end">
            <div className="min-w-[160px] flex-1">
              <label className="text-[#e8e0d5]/80 text-xs block mb-1">Add by member number</label>
              <input
                type="text"
                inputMode="numeric"
                value={memberNumber}
                onChange={(e) => setMemberNumber(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void addByMemberNumber();
                  }
                }}
                placeholder="e.g. 2871588"
                disabled={!canAdd || adding}
                className="w-full px-3 py-2 bg-[#0f0a06] border border-[#d4af37]/30 rounded text-[#e8e0d5] text-sm disabled:opacity-50"
              />
            </div>
            <button
              type="button"
              disabled={!canAdd || adding || !memberNumber.trim()}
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
              Member must have a Stanton stay covering both nights (checked in or reserved).
            </p>
          )}

          {error ? <p className="text-sm text-red-300">{error}</p> : null}
          {success ? <p className="text-sm text-emerald-300/90">{success}</p> : null}

          {loading ? (
            <div className="flex items-center gap-2 text-sm text-[#e8e0d5]/60 py-4">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
              Loading roster…
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#d4af37] mb-2">
                  Registered ({registered.length})
                </h3>
                {registered.length === 0 ? (
                  <p className="text-sm text-[#e8e0d5]/50">No one registered yet.</p>
                ) : (
                  <ul className="divide-y divide-[#d4af37]/15 rounded border border-[#d4af37]/20 overflow-hidden">
                    {registered.map((r, i) => (
                      <li
                        key={r.id}
                        className="px-3 py-2.5 bg-[#0f0a06]/50 text-sm text-[#e8e0d5]"
                      >
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="font-medium text-[#f0d48f]">
                            {i + 1}. {r.memberName ?? "Member"}
                            {r.memberNumber ? (
                              <span className="text-[#e8e0d5]/55 font-normal"> #{r.memberNumber}</span>
                            ) : null}
                          </span>
                          {r.memberEmail ? (
                            <a
                              href={`mailto:${r.memberEmail}`}
                              className="text-xs text-[#d4af37] hover:underline"
                            >
                              {r.memberEmail}
                            </a>
                          ) : null}
                        </div>
                        <p className="text-xs text-[#e8e0d5]/55 mt-0.5">{stayLabel(r) || "Stay linked"}</p>
                      </li>
                    ))}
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
