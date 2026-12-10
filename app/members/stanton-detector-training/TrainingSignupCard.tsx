"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Check, Loader2, Lock, Phone, RefreshCw, TriangleAlert } from "lucide-react";
import {
  STANTON_CAMP_MEMBER_RATES,
  STANTON_DETECTOR_TRAINING_CAMP_PATH,
  STANTON_DETECTOR_TRAINING_DAY_START,
  STANTON_DETECTOR_TRAINING_IMAGES,
  STANTON_DETECTOR_TRAINING_PHONE,
  STANTON_DETECTOR_TRAINING_PHONE_TEL,
  defaultStantonDetectorTrainingSessionId,
  formatStantonTrainingDate,
  shiftStantonTrainingDate,
  type StantonDetectorTrainingAvailability,
  type StantonDetectorTrainingSession,
} from "@/lib/stanton-detector-training";
import type { SessionSignupSnapshot } from "@/lib/stanton-detector-training-server";

const API_PATH = "/api/members/stanton-detector-training";
const NETWORK_ERROR = "We couldn't reach the server. Check your connection and try again.";

const primaryButton =
  "inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] px-5 py-3 font-semibold text-[#1a120b] transition-colors hover:bg-[#f0d48f] disabled:cursor-not-allowed disabled:opacity-60";
const textButton =
  "inline-flex items-center gap-2 text-sm text-[#d4af37] underline-offset-4 hover:text-[#f0d48f] hover:underline disabled:opacity-50";

type LoadResult =
  | { ok: true; snapshot: SessionSignupSnapshot; memberName: string }
  | { ok: false; message: string; noAccess: boolean };

type CardState =
  | { kind: "loading" }
  | { kind: "ready"; snapshot: SessionSignupSnapshot }
  | { kind: "error"; message: string; noAccess: boolean };

type Notice = { tone: "success" | "info" | "error"; text: string };

type ActionResponse = {
  ok?: boolean;
  error?: string;
  code?: string;
  status?: "registered" | "waitlist";
  snapshot?: SessionSignupSnapshot | null;
};

async function loadSnapshot(sessionId: string): Promise<LoadResult> {
  try {
    const res = await fetch(`${API_PATH}?sessionId=${encodeURIComponent(sessionId)}`, { cache: "no-store" });
    const data = await res.json().catch(() => null);
    if (res.ok && data?.session) {
      return { ok: true, snapshot: data as SessionSignupSnapshot, memberName: data.memberName ?? "" };
    }
    return {
      ok: false,
      message: data?.error || "We couldn't load signup right now. Please try again.",
      noAccess: res.status === 401,
    };
  } catch {
    return { ok: false, message: NETWORK_ERROR, noAccess: false };
  }
}

async function postAction(
  sessionId: string,
  action: "register" | "cancel"
): Promise<{ status: number; data: ActionResponse | null } | null> {
  try {
    const res = await fetch(API_PATH, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, action }),
    });
    return { status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return null;
  }
}

function toCardState(result: LoadResult): CardState {
  return result.ok
    ? { kind: "ready", snapshot: result.snapshot }
    : { kind: "error", message: result.message, noAccess: result.noAccess };
}

/** The API falls back to "Member #123" when Salesforce has no name on file. */
function firstNameFrom(memberName: string): string {
  if (!memberName || memberName.startsWith("Member #")) return "";
  return memberName.split(" ")[0] ?? "";
}

const shortDate = (iso: string) => formatStantonTrainingDate(iso);
const longDate = (iso: string) =>
  formatStantonTrainingDate(iso, { weekday: "long", month: "short", day: "numeric" });

/** Compact range for the date picker, e.g. "Jan 11–12" or "Dec 31–Jan 1". */
function shortRange(session: StantonDetectorTrainingSession): string {
  const [first, last] = session.nights;
  const sameMonth = first.slice(0, 7) === last.slice(0, 7);
  const start = formatStantonTrainingDate(first, { month: "short", day: "numeric" });
  const end = formatStantonTrainingDate(last, sameMonth ? { day: "numeric" } : { month: "short", day: "numeric" });
  return `${start}–${end}`;
}

function seatStatus(counts: StantonDetectorTrainingAvailability | undefined): { text: string; full: boolean } | null {
  if (!counts) return null;
  if (counts.spotsRemaining > 0) {
    return { text: `${counts.spotsRemaining} ${counts.spotsRemaining === 1 ? "seat" : "seats"} left`, full: false };
  }
  return { text: "Full · waitlist", full: true };
}

function countsFrom(snapshot: SessionSignupSnapshot): StantonDetectorTrainingAvailability {
  return {
    registeredCount: snapshot.registeredCount,
    waitlistCount: snapshot.waitlistCount,
    spotsRemaining: snapshot.spotsRemaining,
  };
}

const NOTICE_STYLES: Record<Notice["tone"], string> = {
  success: "border-[#d4af37]/40 bg-[#d4af37]/10 text-[#f0d48f]",
  info: "border-[#e8e0d5]/15 bg-[#e8e0d5]/5 text-[#e8e0d5]/85",
  error: "border-red-500/30 bg-red-950/30 text-red-200",
};

function SeatsMeter({
  capacity,
  counts,
}: {
  capacity: number;
  counts: StantonDetectorTrainingAvailability | null;
}) {
  if (!counts) {
    return (
      <div className="mt-5">
        <p className="text-sm text-[#e8e0d5]/70">Limited to {capacity} seats</p>
        <div className="mt-2 h-2 animate-pulse rounded-full bg-[#e8e0d5]/10" />
      </div>
    );
  }
  const claimed = Math.min(capacity, counts.registeredCount);
  const left = counts.spotsRemaining;
  return (
    <div className="mt-5">
      <div className="flex items-end justify-between gap-3">
        {left > 0 ? (
          <p className="text-sm text-[#e8e0d5]/80">
            <span className="font-serif text-3xl font-semibold leading-none tabular-nums text-[#f0d48f]">{left}</span>{" "}
            of {capacity} seats left
          </p>
        ) : (
          <p className="font-serif text-xl font-semibold text-[#f0d48f]">All {capacity} seats claimed</p>
        )}
        {counts.waitlistCount > 0 ? (
          <p className="shrink-0 text-xs text-[#e8e0d5]/60">{counts.waitlistCount} on the waitlist</p>
        ) : null}
      </div>
      <div
        role="progressbar"
        aria-label="Seats claimed"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={claimed}
        className="mt-2 h-2 overflow-hidden rounded-full bg-[#e8e0d5]/10"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#b8942a] to-[#f0d48f]"
          style={{ width: `${capacity > 0 ? (claimed / capacity) * 100 : 100}%` }}
        />
      </div>
    </div>
  );
}

function Step({
  n,
  title,
  done,
  last = false,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  return (
    <li className="relative flex gap-3.5">
      {!last ? <span aria-hidden className="absolute -bottom-5 left-[13px] top-8 w-px bg-[#d4af37]/20" /> : null}
      <span
        aria-hidden
        className={`relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
          done ? "bg-[#d4af37] text-[#1a120b]" : "border border-[#d4af37]/50 bg-[#0f0a06] text-[#d4af37]"
        }`}
      >
        {done ? <Check className="h-4 w-4" strokeWidth={3} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold leading-7 text-[#f0d48f]">
          {done ? <span className="sr-only">Done: </span> : null}
          {title}
        </h3>
        <div className="mt-1.5 space-y-3 text-sm leading-relaxed text-[#e8e0d5]/80">{children}</div>
      </div>
    </li>
  );
}

function CancelControls({
  open,
  onOpenChange,
  onConfirm,
  pending,
  disabled,
  triggerLabel,
  prompt,
  confirmLabel,
  keepLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  pending: boolean;
  disabled: boolean;
  triggerLabel: string;
  prompt: string;
  confirmLabel: string;
  keepLabel: string;
}) {
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        disabled={disabled}
        className="text-sm text-[#e8e0d5]/60 underline underline-offset-4 hover:text-[#f0d48f] disabled:opacity-50"
      >
        {triggerLabel}
      </button>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-[#e8e0d5]/15 bg-[#1a120b] p-3">
      <p className="text-[#e8e0d5]/85">{prompt}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onConfirm}
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg border border-red-400/40 px-3 py-1.5 text-sm font-medium text-red-200 hover:bg-red-950/40 disabled:opacity-60"
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
          {confirmLabel}
        </button>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          disabled={pending}
          className="px-3 py-1.5 text-sm text-[#e8e0d5]/70 hover:text-[#f0d48f] disabled:opacity-50"
        >
          {keepLabel}
        </button>
      </div>
    </div>
  );
}

/** Signup for the open sessions; members pick a date, then book a covering stay and claim a seat. */
export function TrainingSignupCard({
  sessions,
  initialAvailability,
}: {
  sessions: StantonDetectorTrainingSession[];
  initialAvailability: Record<string, StantonDetectorTrainingAvailability>;
}) {
  const [sessionId, setSessionId] = useState(
    () => defaultStantonDetectorTrainingSessionId(sessions, initialAvailability) ?? sessions[0].id
  );
  const [availability, setAvailability] = useState(initialAvailability);
  const [state, setState] = useState<CardState>({ kind: "loading" });
  const [memberName, setMemberName] = useState("");
  const [busy, setBusy] = useState<"register" | "cancel" | "refresh" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const pickerName = useId();

  const session = sessions.find((s) => s.id === sessionId) ?? sessions[0];

  useEffect(() => {
    let active = true;
    loadSnapshot(session.id).then((result) => {
      if (!active) return;
      setState(toCardState(result));
      if (result.ok) {
        setMemberName(result.memberName);
        setAvailability((prev) => ({ ...prev, [session.id]: countsFrom(result.snapshot) }));
      }
    });
    return () => {
      active = false;
    };
  }, [session.id]);

  function selectSession(id: string) {
    if (id === session.id) return;
    setSessionId(id);
    setState({ kind: "loading" });
    setNotice(null);
    setConfirmingCancel(false);
  }

  function showSnapshot(snap: SessionSignupSnapshot) {
    setState({ kind: "ready", snapshot: snap });
    setAvailability((prev) => ({ ...prev, [snap.session.id]: countsFrom(snap) }));
  }

  async function reload(): Promise<LoadResult> {
    const result = await loadSnapshot(session.id);
    if (result.ok) {
      showSnapshot(result.snapshot);
      setMemberName(result.memberName);
    } else {
      setState(toCardState(result));
    }
    return result;
  }

  async function retry() {
    setBusy("refresh");
    setNotice(null);
    await reload();
    setBusy(null);
  }

  async function checkStayAgain() {
    setBusy("refresh");
    setNotice(null);
    const result = await reload();
    if (result.ok) {
      setNotice(
        result.snapshot.coveringReservation
          ? { tone: "success", text: "Found your Stanton stay. It covers both nights." }
          : {
              tone: "info",
              text: "We still don't see a Stanton stay covering both nights. If you just booked, give it a minute and check again.",
            }
      );
    }
    setBusy(null);
  }

  async function register() {
    setBusy("register");
    setNotice(null);
    const result = await postAction(session.id, "register");
    if (!result) {
      setNotice({ tone: "error", text: NETWORK_ERROR });
    } else if (result.status === 401) {
      setState({ kind: "error", message: result.data?.error ?? "", noAccess: true });
    } else if (result.data?.ok) {
      if (result.data.snapshot) showSnapshot(result.data.snapshot);
      else await reload();
      setNotice({
        tone: "success",
        text:
          result.data.status === "waitlist"
            ? `Done. You're on the waitlist for ${session.label}.`
            : `Done. Your seat for ${session.label} is saved.`,
      });
    } else {
      setNotice({ tone: "error", text: result.data?.error || "We couldn't save your seat. Please try again." });
      if (result.data?.code === "needs_reservation") await reload();
    }
    setBusy(null);
  }

  async function cancel(leavingWaitlist: boolean) {
    setBusy("cancel");
    setNotice(null);
    const result = await postAction(session.id, "cancel");
    if (!result) {
      setNotice({ tone: "error", text: NETWORK_ERROR });
    } else if (result.status === 401) {
      setState({ kind: "error", message: result.data?.error ?? "", noAccess: true });
    } else if (result.data?.ok) {
      if (result.data.snapshot) showSnapshot(result.data.snapshot);
      else await reload();
      setConfirmingCancel(false);
      setNotice({
        tone: "info",
        text: leavingWaitlist
          ? "You've left the waitlist."
          : "Your seat is released. Thanks for opening it up for another member.",
      });
    } else {
      setNotice({ tone: "error", text: result.data?.error || "We couldn't update your signup. Please try again." });
    }
    setBusy(null);
  }

  const snapshot = state.kind === "ready" ? state.snapshot : null;
  const titleId = `${pickerName}-title`;
  const weekdays = session.nights.map((night) => formatStantonTrainingDate(night, { weekday: "long" })).join(" and ");

  function renderSteps(snap: SessionSignupSnapshot) {
    const reg = snap.myRegistration;
    const stay = snap.coveringReservation;
    const full = snap.spotsRemaining === 0;
    const isBusy = busy !== null;
    const firstName = firstNameFrom(memberName);

    let seatTitle: string;
    let seatBody: ReactNode;
    if (reg?.status === "registered") {
      seatTitle = "Seat confirmed";
      seatBody = (
        <>
          <div className="rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10 p-4">
            <p className="font-serif text-lg font-semibold text-[#f0d48f]">
              {firstName ? `You're in, ${firstName}.` : "You're in."}
            </p>
            <p className="mt-1 text-[#e8e0d5]/85">
              See you in the Opera House at {STANTON_DETECTOR_TRAINING_DAY_START} on {longDate(session.nights[0])}.
            </p>
          </div>
          <CancelControls
            open={confirmingCancel}
            onOpenChange={setConfirmingCancel}
            onConfirm={() => cancel(false)}
            pending={busy === "cancel"}
            disabled={isBusy}
            triggerLabel="Can't make it? Release your seat"
            prompt="Release your seat so another member can have it?"
            confirmLabel="Yes, release my seat"
            keepLabel="Keep my seat"
          />
        </>
      );
    } else if (reg?.status === "waitlist") {
      seatTitle = reg.waitlistPosition ? `You're #${reg.waitlistPosition} on the waitlist` : "You're on the waitlist";
      seatBody = (
        <>
          <p>
            When a seat opens, the first member on the waitlist moves into it automatically. Check back here for your
            status.
          </p>
          {stay ? <p>Keep your Stanton stay booked so you&apos;re ready if a seat comes through.</p> : null}
          <CancelControls
            open={confirmingCancel}
            onOpenChange={setConfirmingCancel}
            onConfirm={() => cancel(true)}
            pending={busy === "cancel"}
            disabled={isBusy}
            triggerLabel="Leave the waitlist"
            prompt="Leave the waitlist? You'll lose your place in line."
            confirmLabel="Yes, leave the waitlist"
            keepLabel="Stay on it"
          />
        </>
      );
    } else if (!stay) {
      seatTitle = "Claim your free seat";
      seatBody = (
        <p className="flex gap-2 text-[#e8e0d5]/65">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {full
            ? "Seats are full right now. Once your stay is booked, you can join the waitlist."
            : "Unlocks once your Stanton stay covers both nights."}
        </p>
      );
    } else if (!full) {
      seatTitle = "Claim your free seat";
      seatBody = (
        <>
          <button type="button" onClick={register} disabled={isBusy} className={primaryButton}>
            {busy === "register" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Claim my free seat
          </button>
          <p className="text-xs text-[#e8e0d5]/60">Plans change? You can release your seat here anytime.</p>
        </>
      );
    } else {
      seatTitle = "Join the waitlist";
      seatBody = (
        <>
          <p>
            All {session.capacity} seats are taken.{" "}
            {snap.waitlistCount > 0
              ? `${snap.waitlistCount} ${snap.waitlistCount === 1 ? "member is" : "members are"} already waiting.`
              : "You'd be first in line."}
          </p>
          <button type="button" onClick={register} disabled={isBusy} className={primaryButton}>
            {busy === "register" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            Join the waitlist
          </button>
        </>
      );
    }

    return (
      <ol className="space-y-5">
        <Step n={1} done={!!stay} title={stay ? "Stanton stay booked" : "Book your Stanton stay"}>
          {stay ? (
            <p>
              {shortDate(stay.checkInDate)} to {shortDate(stay.checkOutDate)}. That covers both nights.
            </p>
          ) : (
            <>
              {reg ? (
                <p className="text-[#f0d48f]">
                  We don&apos;t see a Stanton stay covering both nights anymore. Book one so you can take part.
                </p>
              ) : null}
              <div className="flex gap-3">
                <span className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#d4af37]/25">
                  <Image
                    src={STANTON_DETECTOR_TRAINING_IMAGES.stantonCamp}
                    alt=""
                    fill
                    sizes="64px"
                    className="object-cover"
                  />
                </span>
                <p>
                  Check in by <strong className="text-[#e8e0d5]">{shortDate(session.checkInOnOrBefore)}</strong> and
                  check out <strong className="text-[#e8e0d5]">{shortDate(session.checkOutOnOrAfter)}</strong> or later.
                  Member rates are ${STANTON_CAMP_MEMBER_RATES.dryPerNightUsd}/night dry or $
                  {STANTON_CAMP_MEMBER_RATES.hookupsPerNightUsd}/night with hookups.
                </p>
              </div>
              <p className="text-xs text-[#e8e0d5]/60">
                Tip: arrive {longDate(shiftStantonTrainingDate(session.nights[0], -1))} to be settled for the{" "}
                {STANTON_DETECTOR_TRAINING_DAY_START} start.
              </p>
              <Link
                href={STANTON_DETECTOR_TRAINING_CAMP_PATH}
                target="_blank"
                rel="noopener noreferrer"
                className={primaryButton}
              >
                Book your Stanton stay
              </Link>
              <p className="text-xs text-[#e8e0d5]/60">
                Opens in a new tab. After you book, return here and tap &ldquo;Already booked? Check again.&rdquo;
              </p>
              <button type="button" onClick={checkStayAgain} disabled={isBusy} className={textButton}>
                {busy === "refresh" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden />
                )}
                Already booked? Check again
              </button>
            </>
          )}
        </Step>
        <Step n={2} done={reg?.status === "registered"} title={seatTitle} last>
          {seatBody}
        </Step>
      </ol>
    );
  }

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={state.kind === "loading"}
      className="overflow-hidden rounded-2xl border-2 border-[#d4af37]/60 bg-[#0f0a06]/95 shadow-2xl shadow-black/40"
    >
      <header className="border-b border-[#d4af37]/15 bg-gradient-to-br from-[#0f3d1e]/60 via-[#0f0a06] to-[#0f0a06] px-5 pb-5 pt-5 sm:px-6 sm:pt-6">
        <p className="text-xs uppercase tracking-[0.18em] text-[#d4af37]">Free for LDMA members</p>
        {sessions.length > 1 ? (
          <fieldset className="mt-3">
            <legend className="text-sm font-semibold text-[#e8e0d5]">Training dates</legend>
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-2">
              {sessions.map((s) => {
                const selected = s.id === session.id;
                const status = seatStatus(availability[s.id]);
                return (
                  <label
                    key={s.id}
                    className={`flex cursor-pointer flex-col items-center rounded-lg border px-2 py-2 text-center transition-colors has-[:disabled]:cursor-not-allowed has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#f0d48f]/70 ${
                      selected
                        ? "border-[#d4af37] bg-[#d4af37]/15"
                        : "border-[#e8e0d5]/15 bg-[#0f0a06]/60 hover:border-[#d4af37]/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name={pickerName}
                      value={s.id}
                      checked={selected}
                      onChange={() => selectSession(s.id)}
                      disabled={busy !== null}
                      className="sr-only"
                    />
                    <span className={`text-sm font-semibold ${selected ? "text-[#f0d48f]" : "text-[#e8e0d5]/90"}`}>
                      {shortRange(s)}
                    </span>
                    {status ? (
                      <span className={`mt-0.5 text-[11px] ${status.full ? "text-amber-200/80" : "text-[#e8e0d5]/60"}`}>
                        {status.text}
                      </span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}
        <h2
          id={titleId}
          className={`font-serif text-2xl font-semibold text-[#f0d48f] ${sessions.length > 1 ? "mt-4" : "mt-1.5"}`}
        >
          {session.label}
        </h2>
        <p className="mt-1 text-sm text-[#e8e0d5]/70">
          {weekdays} at Stanton with {session.trainerName}
        </p>
        <SeatsMeter
          capacity={session.capacity}
          counts={snapshot ? countsFrom(snapshot) : (availability[session.id] ?? null)}
        />
      </header>

      <div className="space-y-5 px-5 py-5 sm:px-6">
        <div aria-live="polite">
          {notice ? (
            <p
              role={notice.tone === "error" ? "alert" : undefined}
              className={`rounded-lg border px-3 py-2 text-sm ${NOTICE_STYLES[notice.tone]}`}
            >
              {notice.text}
            </p>
          ) : null}
        </div>

        {state.kind === "loading" ? (
          <p className="flex items-center gap-2 text-sm text-[#e8e0d5]/70">
            <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" aria-hidden />
            Checking your Stanton stay and seat…
          </p>
        ) : state.kind === "error" ? (
          state.noAccess ? (
            <div className="space-y-2">
              <h3 className="font-semibold text-[#f0d48f]">We couldn&apos;t confirm your membership</h3>
              <p className="text-sm leading-relaxed text-[#e8e0d5]/80">
                This training is free for active LDMA members. If your membership is current, call Member Services at{" "}
                {STANTON_DETECTOR_TRAINING_PHONE} and we&apos;ll take a look.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-sm text-red-200">
                {state.message}
              </p>
              <button type="button" onClick={retry} disabled={busy !== null} className={textButton}>
                {busy === "refresh" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden />
                )}
                Try again
              </button>
            </div>
          )
        ) : (
          renderSteps(state.snapshot)
        )}
      </div>

      <footer className="space-y-2 border-t border-[#d4af37]/15 px-5 py-4 text-xs text-[#e8e0d5]/70 sm:px-6">
        <p className="flex gap-2">
          <TriangleAlert className="mt-px h-4 w-4 shrink-0 text-[#d4af37]" aria-hidden />
          You must be checked in at Stanton both nights to take part.
        </p>
        <a
          href={`tel:${STANTON_DETECTOR_TRAINING_PHONE_TEL}`}
          className="inline-flex items-center gap-2 text-[#d4af37] hover:text-[#f0d48f]"
        >
          <Phone className="h-4 w-4" aria-hidden /> Questions? Call {STANTON_DETECTOR_TRAINING_PHONE}
        </a>
      </footer>
    </section>
  );
}
