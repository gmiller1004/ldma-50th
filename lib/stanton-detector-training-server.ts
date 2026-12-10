/**
 * Server helpers for Stanton detector training signup:
 * member auth, covering Stanton reservation check, capacity, register / waitlist.
 */

import { cookies } from "next/headers";
import { hasDb, sql } from "@/lib/db";
import { toDateOnlyStr } from "@/lib/reservation-dates";
import { lookupMember, type MemberLookupResult } from "@/lib/salesforce";
import { verifySessionToken } from "@/lib/session";
import {
  STANTON_DETECTOR_TRAINING_CAMP_SLUG,
  STANTON_DETECTOR_TRAINING_PATH,
  getStantonDetectorTrainingSession,
  reservationCoversTrainingSession,
  staysCoverTrainingSession,
  type StantonDetectorTrainingAvailability,
  type StantonDetectorTrainingRegistrationStatus,
  type StantonDetectorTrainingSession,
} from "@/lib/stanton-detector-training";
import { sendStantonDetectorTrainingStatusEmail } from "@/lib/sendgrid";

function detectorTrainingManageUrl(): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://myldma.com").replace(/\/$/, "");
  return `${base}${STANTON_DETECTOR_TRAINING_PATH}`;
}

function notifyDetectorTrainingStatus(input: {
  email: string | null | undefined;
  memberName: string;
  kind: "confirmed" | "waitlist" | "promoted";
  session: StantonDetectorTrainingSession;
  waitlistPosition?: number | null;
}): void {
  const to = input.email?.trim();
  if (!to) return;
  void sendStantonDetectorTrainingStatusEmail({
    to,
    memberName: input.memberName,
    kind: input.kind,
    sessionLabel: input.session.label,
    trainerName: input.session.trainerName,
    locationLabel: input.session.locationLabel,
    manageUrl: detectorTrainingManageUrl(),
    waitlistPosition: input.waitlistPosition,
  }).catch((e) => console.error("[stanton-detector-training] status email failed:", e));
}

export type CoveringStantonReservation = {
  id: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
  invoiceNumber: string | null;
};

/** Unsynced / loosely named covering stay staff can link to a Salesforce member. */
export type UnsyncedStayCandidate = {
  id: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
  invoiceNumber: string | null;
  displayName: string;
  siteName: string | null;
  reservationType: string;
  memberNumber: string | null;
  memberContactId: string | null;
};

/** Stay for this member that is in camp but does not cover the session nights. */
export type NearMissStay = {
  id: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
  invoiceNumber: string | null;
  siteName: string | null;
};

export type StantonDetectorTrainingMemberContext = {
  member: MemberLookupResult & { contactId: string };
  memberNumber: string;
  memberName: string;
};

export type StantonDetectorTrainingRow = {
  id: string;
  sessionId: string;
  status: StantonDetectorTrainingRegistrationStatus;
  campReservationId: string | null;
  waitlistPosition: number | null;
  createdAt: string;
};

export type SessionSignupSnapshot = {
  session: StantonDetectorTrainingSession;
  registeredCount: number;
  waitlistCount: number;
  spotsRemaining: number;
  coveringReservation: CoveringStantonReservation | null;
  myRegistration: StantonDetectorTrainingRow | null;
};

/** Logged-in LDMA member (primary or companion with access). */
export async function getStantonDetectorTrainingMemberContext(): Promise<StantonDetectorTrainingMemberContext | null> {
  const token = (await cookies()).get("member_session")?.value;
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session) return null;
  const member = await lookupMember(session.memberNumber);
  if (!member.valid || !member.contactId || !member.hasMemberAccess) return null;
  return {
    member: member as MemberLookupResult & { contactId: string },
    memberNumber: session.memberNumber,
    memberName:
      [member.firstName, member.lastName].filter(Boolean).join(" ").trim() ||
      `Member #${session.memberNumber}`,
  };
}

function reservationCoversSession(
  checkIn: string,
  checkOut: string,
  session: StantonDetectorTrainingSession
): boolean {
  return reservationCoversTrainingSession(checkIn, checkOut, session);
}

/** Find Stanton stay(s) for this member that cover every session night (one stay or back-to-back). */
export async function findCoveringStantonReservation(input: {
  contactId: string;
  memberNumber: string | null;
  session: StantonDetectorTrainingSession;
}): Promise<CoveringStantonReservation | null> {
  if (!hasDb() || !sql) return null;
  const memberNumber = input.memberNumber?.trim() || null;
  const rows = (await sql`
    SELECT id, check_in_date, check_out_date, status, invoice_number
    FROM camp_reservations
    WHERE camp_slug = ${STANTON_DETECTOR_TRAINING_CAMP_SLUG}
      AND status IN ('reserved', 'confirmed', 'checked_in', 'pending')
      AND (
        member_contact_id = ${input.contactId}
        OR (${memberNumber}::text IS NOT NULL AND member_number = ${memberNumber})
      )
    ORDER BY check_in_date ASC
  `) as {
    id: string;
    check_in_date: string | Date;
    check_out_date: string | Date;
    status: string;
    invoice_number: string | null;
  }[];

  const stays = rows.map((row) => ({
    id: row.id,
    checkInDate: toDateOnlyStr(row.check_in_date),
    checkOutDate: toDateOnlyStr(row.check_out_date),
    status: row.status,
    invoiceNumber: row.invoice_number,
  }));

  // Prefer a single stay that covers the whole session.
  for (const stay of stays) {
    if (reservationCoversSession(stay.checkInDate, stay.checkOutDate, input.session)) {
      return {
        id: stay.id,
        checkInDate: stay.checkInDate,
        checkOutDate: stay.checkOutDate,
        status: stay.status,
        invoiceNumber: stay.invoiceNumber,
      };
    }
  }

  // Otherwise allow multiple stays that together cover every training night
  // (e.g. Dec 27–29 + Dec 29–30 for a Dec 28–29 session).
  if (!staysCoverTrainingSession(stays, input.session)) return null;

  const primary = stays[0]!;
  const last = stays[stays.length - 1]!;
  const invoices = stays
    .map((s) => s.invoiceNumber)
    .filter((v): v is string => Boolean(v?.trim()));
  return {
    id: primary.id,
    checkInDate: primary.checkInDate,
    checkOutDate: last.checkOutDate,
    status: primary.status,
    invoiceNumber: invoices.length > 0 ? invoices.join(" + ") : null,
  };
}

export async function countSessionRegistrations(
  sessionId: string
): Promise<{
  /** Seat units used by registered rows (each person + optional plus-one). Used for capacity. */
  registered: number;
  registeredPeople: number;
  plusOneCount: number;
  waitlist: number;
}> {
  if (!hasDb() || !sql) {
    return { registered: 0, registeredPeople: 0, plusOneCount: 0, waitlist: 0 };
  }
  const rows = (await sql`
    SELECT
      COUNT(*) FILTER (WHERE status = 'registered')::int AS registered_people,
      COALESCE(
        SUM(CASE WHEN status = 'registered' AND plus_one THEN 1 ELSE 0 END),
        0
      )::int AS plus_one_count,
      COUNT(*) FILTER (WHERE status = 'waitlist')::int AS waitlist
    FROM stanton_detector_training_registrations
    WHERE session_id = ${sessionId} AND status IN ('registered', 'waitlist')
  `) as {
    registered_people: number;
    plus_one_count: number;
    waitlist: number;
  }[];
  const row = rows[0];
  const registeredPeople = row?.registered_people ?? 0;
  const plusOneCount = row?.plus_one_count ?? 0;
  return {
    registered: registeredPeople + plusOneCount,
    registeredPeople,
    plusOneCount,
    waitlist: row?.waitlist ?? 0,
  };
}

/** Seat counts for each session, keyed by id (for the signup date picker). */
export async function getStantonDetectorTrainingAvailability(
  sessions: StantonDetectorTrainingSession[]
): Promise<Record<string, StantonDetectorTrainingAvailability>> {
  const entries = await Promise.all(
    sessions.map(async (session) => {
      const counts = await countSessionRegistrations(session.id);
      return [
        session.id,
        {
          registeredCount: counts.registered,
          waitlistCount: counts.waitlist,
          spotsRemaining: Math.max(0, session.capacity - counts.registered),
        },
      ] as const;
    })
  );
  return Object.fromEntries(entries);
}

export async function getMySessionRegistration(
  sessionId: string,
  contactId: string
): Promise<StantonDetectorTrainingRow | null> {
  if (!hasDb() || !sql) return null;
  // Position is computed live: the stored waitlist_position doesn't shift when members ahead leave or move up.
  const rows = (await sql`
    SELECT r.id, r.session_id, r.status, r.camp_reservation_id, r.created_at,
      CASE WHEN r.status = 'waitlist' THEN (
        SELECT COUNT(*)::int
        FROM stanton_detector_training_registrations w
        WHERE w.session_id = r.session_id
          AND w.status = 'waitlist'
          AND w.created_at <= r.created_at
      ) END AS waitlist_position
    FROM stanton_detector_training_registrations r
    WHERE r.session_id = ${sessionId}
      AND r.member_contact_id = ${contactId}
      AND r.status IN ('registered', 'waitlist')
    LIMIT 1
  `) as {
    id: string;
    session_id: string;
    status: StantonDetectorTrainingRegistrationStatus;
    camp_reservation_id: string | null;
    waitlist_position: number | null;
    created_at: string | Date;
  }[];
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    sessionId: row.session_id,
    status: row.status,
    campReservationId: row.camp_reservation_id,
    waitlistPosition: row.waitlist_position,
    createdAt: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
  };
}

export async function getSessionSignupSnapshot(
  sessionId: string,
  ctx: StantonDetectorTrainingMemberContext
): Promise<SessionSignupSnapshot | { error: string }> {
  const session = getStantonDetectorTrainingSession(sessionId);
  if (!session) return { error: "That session was not found." };
  if (session.status !== "announced") return { error: "That session is not open for signup yet." };
  if (!hasDb()) return { error: "Registration is temporarily unavailable." };

  const [counts, coveringReservation, myRegistration] = await Promise.all([
    countSessionRegistrations(sessionId),
    findCoveringStantonReservation({
      contactId: ctx.member.contactId,
      memberNumber: ctx.memberNumber,
      session,
    }),
    getMySessionRegistration(sessionId, ctx.member.contactId),
  ]);

  return {
    session,
    registeredCount: counts.registered,
    waitlistCount: counts.waitlist,
    spotsRemaining: Math.max(0, session.capacity - counts.registered),
    coveringReservation,
    myRegistration,
  };
}

export type RegisterResult =
  | { ok: true; status: "registered" | "waitlist"; waitlistPosition: number | null; registrationId: string }
  | { ok: false; error: string; code?: "needs_reservation" | "already_registered" | "session_closed" | "unavailable" };

/**
 * Claim a seat or join the waitlist. Requires a covering Stanton reservation.
 * Uses a short transaction-ish pattern: re-count then insert; unique index prevents doubles.
 */
export async function registerForStantonDetectorTraining(
  sessionId: string,
  ctx: StantonDetectorTrainingMemberContext
): Promise<RegisterResult> {
  const session = getStantonDetectorTrainingSession(sessionId);
  if (!session || session.status !== "announced") {
    return { ok: false, error: "That session is not open for signup.", code: "session_closed" };
  }
  if (!hasDb() || !sql) {
    return { ok: false, error: "Registration is temporarily unavailable.", code: "unavailable" };
  }

  const existing = await getMySessionRegistration(sessionId, ctx.member.contactId);
  if (existing) {
    return {
      ok: true,
      status: existing.status === "waitlist" ? "waitlist" : "registered",
      waitlistPosition: existing.waitlistPosition,
      registrationId: existing.id,
    };
  }

  const covering = await findCoveringStantonReservation({
    contactId: ctx.member.contactId,
    memberNumber: ctx.memberNumber,
    session,
  });
  if (!covering) {
    return {
      ok: false,
      error: `Book a Stanton stay that covers both nights (${session.label}) before you can claim a seat.`,
      code: "needs_reservation",
    };
  }

  const { registered, waitlist } = await countSessionRegistrations(sessionId);
  const status: "registered" | "waitlist" = registered < session.capacity ? "registered" : "waitlist";
  const waitlistPosition = status === "waitlist" ? waitlist + 1 : null;

  try {
    const rows = (await sql`
      INSERT INTO stanton_detector_training_registrations (
        session_id, member_contact_id, member_number, member_name, member_email,
        status, camp_reservation_id, waitlist_position
      ) VALUES (
        ${sessionId}, ${ctx.member.contactId}, ${ctx.memberNumber}, ${ctx.memberName},
        ${ctx.member.email ?? null}, ${status}, ${covering.id}, ${waitlistPosition}
      )
      RETURNING id, status, waitlist_position
    `) as { id: string; status: "registered" | "waitlist"; waitlist_position: number | null }[];

    const row = rows[0];
    if (!row) return { ok: false, error: "Could not save your registration. Please try again.", code: "unavailable" };
    notifyDetectorTrainingStatus({
      email: ctx.member.email,
      memberName: ctx.memberName,
      kind: row.status === "waitlist" ? "waitlist" : "confirmed",
      session,
      waitlistPosition: row.waitlist_position,
    });
    return {
      ok: true,
      status: row.status,
      waitlistPosition: row.waitlist_position,
      registrationId: row.id,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("stanton_detector_training_active_member_uidx") || msg.toLowerCase().includes("unique")) {
      const again = await getMySessionRegistration(sessionId, ctx.member.contactId);
      if (again) {
        return {
          ok: true,
          status: again.status === "waitlist" ? "waitlist" : "registered",
          waitlistPosition: again.waitlistPosition,
          registrationId: again.id,
        };
      }
    }
    console.error("[stanton-detector-training] register failed:", e);
    return { ok: false, error: "Could not complete signup. Please try again.", code: "unavailable" };
  }
}

export type StaffRegistrationRow = {
  id: string;
  sessionId: string;
  memberContactId: string;
  memberNumber: string | null;
  memberName: string | null;
  memberEmail: string | null;
  status: "registered" | "waitlist";
  waitlistPosition: number | null;
  plusOne: boolean;
  campReservationId: string | null;
  coveringStayStatus: string | null;
  coveringCheckIn: string | null;
  coveringCheckOut: string | null;
  coveringSiteName: string | null;
  coveringInvoiceNumber: string | null;
  coveringGuestPhone: string | null;
  createdAt: string;
};

/** Staff roster: registered then waitlist (live waitlist positions). */
export async function listSessionRegistrationsForStaff(
  sessionId: string
): Promise<StaffRegistrationRow[]> {
  if (!hasDb() || !sql) return [];
  const rows = (await sql`
    SELECT
      r.id,
      r.session_id,
      r.member_contact_id,
      r.member_number,
      r.member_name,
      r.member_email,
      r.status,
      COALESCE(r.plus_one, false) AS plus_one,
      r.camp_reservation_id,
      r.created_at,
      CASE WHEN r.status = 'waitlist' THEN (
        SELECT COUNT(*)::int
        FROM stanton_detector_training_registrations w
        WHERE w.session_id = r.session_id
          AND w.status = 'waitlist'
          AND w.created_at <= r.created_at
      ) END AS waitlist_position,
      cr.status AS covering_stay_status,
      cr.check_in_date AS covering_check_in,
      cr.check_out_date AS covering_check_out,
      cr.invoice_number AS covering_invoice_number,
      cr.guest_phone AS covering_guest_phone,
      cs.name AS covering_site_name
    FROM stanton_detector_training_registrations r
    LEFT JOIN camp_reservations cr ON cr.id = r.camp_reservation_id
    LEFT JOIN camp_sites cs ON cs.id = cr.site_id
    WHERE r.session_id = ${sessionId}
      AND r.status IN ('registered', 'waitlist')
    ORDER BY
      CASE WHEN r.status = 'registered' THEN 0 ELSE 1 END,
      r.created_at ASC
  `) as {
    id: string;
    session_id: string;
    member_contact_id: string;
    member_number: string | null;
    member_name: string | null;
    member_email: string | null;
    status: "registered" | "waitlist";
    plus_one: boolean;
    camp_reservation_id: string | null;
    created_at: string | Date;
    waitlist_position: number | null;
    covering_stay_status: string | null;
    covering_check_in: string | Date | null;
    covering_check_out: string | Date | null;
    covering_invoice_number: string | null;
    covering_guest_phone: string | null;
    covering_site_name: string | null;
  }[];

  return rows.map((row) => ({
    id: row.id,
    sessionId: row.session_id,
    memberContactId: row.member_contact_id,
    memberNumber: row.member_number,
    memberName: row.member_name,
    memberEmail: row.member_email,
    status: row.status,
    waitlistPosition: row.waitlist_position,
    plusOne: row.plus_one === true,
    campReservationId: row.camp_reservation_id,
    coveringStayStatus: row.covering_stay_status,
    coveringCheckIn: row.covering_check_in ? toDateOnlyStr(row.covering_check_in) : null,
    coveringCheckOut: row.covering_check_out ? toDateOnlyStr(row.covering_check_out) : null,
    coveringSiteName: row.covering_site_name,
    coveringInvoiceNumber: row.covering_invoice_number,
    coveringGuestPhone: row.covering_guest_phone,
    createdAt: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
  }));
}

/**
 * Staff: toggle plus-one guest on a registered signup. Counts as a second seat.
 */
export async function staffSetPlusOne(
  sessionId: string,
  registrationId: string,
  plusOne: boolean
): Promise<
  | { ok: true }
  | { ok: false; error: string; code?: "full" | "not_found" | "unavailable" }
> {
  const session = getStantonDetectorTrainingSession(sessionId);
  if (!session) return { ok: false, error: "Session not found.", code: "not_found" };
  if (!hasDb() || !sql) return { ok: false, error: "Unavailable.", code: "unavailable" };

  const rows = (await sql`
    SELECT id, session_id, status, COALESCE(plus_one, false) AS plus_one
    FROM stanton_detector_training_registrations
    WHERE id = ${registrationId}
      AND session_id = ${sessionId}
    LIMIT 1
  `) as { id: string; session_id: string; status: string; plus_one: boolean }[];
  const row = rows[0];
  if (!row) return { ok: false, error: "Registration not found.", code: "not_found" };
  if (row.status !== "registered") {
    return { ok: false, error: "Plus-one is only available for registered seats (not waitlist)." };
  }
  if (row.plus_one === plusOne) return { ok: true };

  if (plusOne) {
    const counts = await countSessionRegistrations(sessionId);
    if (counts.registered >= session.capacity) {
      return {
        ok: false,
        error: `No seats left for a plus-one (${counts.registered}/${session.capacity} filled).`,
        code: "full",
      };
    }
  }

  await sql`
    UPDATE stanton_detector_training_registrations
    SET plus_one = ${plusOne}, updated_at = NOW()
    WHERE id = ${registrationId} AND session_id = ${sessionId}
  `;
  return { ok: true };
}

function stayDisplayName(row: {
  member_display_name: string | null;
  guest_first_name: string | null;
  guest_last_name: string | null;
}): string {
  const memberName = row.member_display_name?.trim();
  if (memberName) return memberName;
  return [row.guest_first_name, row.guest_last_name].filter(Boolean).join(" ").trim() || "Guest";
}

function nameTokensMatch(stayName: string, displayName: string): boolean {
  const stay = stayName.toLowerCase().trim();
  const tokens = displayName
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z]/g, ""))
    .filter((t) => t.length > 1);
  if (tokens.length === 0 || !stay) return false;
  const last = tokens[tokens.length - 1]!;
  if (!stay.includes(last)) return false;
  if (tokens.length === 1) return true;
  const first = tokens[0]!;
  // Accept last-name-only hits; prefer first+last when both present on the stay
  return stay.includes(first) || tokens.length === 1;
}

/**
 * Covering Stanton stays that look like this member by name but aren't linked
 * (or are guest stays). Staff pick one to sync + add.
 */
export async function findUnsyncedCoveringStayCandidates(input: {
  displayName: string;
  session: StantonDetectorTrainingSession;
  /** Exclude stays already owned by this Salesforce contact. */
  excludeContactId?: string | null;
}): Promise<UnsyncedStayCandidate[]> {
  if (!hasDb() || !sql) return [];
  const name = input.displayName.trim();
  if (name.length < 3) return [];
  const lastToken =
    name
      .split(/\s+/)
      .map((t) => t.replace(/[^a-zA-Z]/g, ""))
      .filter((t) => t.length > 1)
      .pop() ?? name;
  if (lastToken.length < 2) return [];

  const rows = (await sql`
    SELECT r.id, r.check_in_date, r.check_out_date, r.status, r.invoice_number,
           r.member_display_name, r.guest_first_name, r.guest_last_name,
           r.reservation_type, r.member_number, r.member_contact_id, s.name AS site_name
    FROM camp_reservations r
    LEFT JOIN camp_sites s ON s.id = r.site_id
    WHERE r.camp_slug = ${STANTON_DETECTOR_TRAINING_CAMP_SLUG}
      AND r.status IN ('reserved', 'confirmed', 'checked_in', 'pending')
      AND r.check_in_date <= ${input.session.checkInOnOrBefore}
      AND r.check_out_date >= ${input.session.checkOutOnOrAfter}
      AND (
        r.member_contact_id IS NULL OR TRIM(r.member_contact_id) = ''
        OR r.reservation_type = 'guest'
      )
      AND (
        r.member_display_name ILIKE ${"%" + lastToken + "%"}
        OR r.guest_last_name ILIKE ${"%" + lastToken + "%"}
        OR CONCAT(COALESCE(r.guest_first_name, ''), ' ', COALESCE(r.guest_last_name, ''))
          ILIKE ${"%" + lastToken + "%"}
      )
    ORDER BY r.check_in_date ASC
    LIMIT 25
  `) as {
    id: string;
    check_in_date: string | Date;
    check_out_date: string | Date;
    status: string;
    invoice_number: string | null;
    member_display_name: string | null;
    guest_first_name: string | null;
    guest_last_name: string | null;
    reservation_type: string;
    member_number: string | null;
    member_contact_id: string | null;
    site_name: string | null;
  }[];

  const exclude = input.excludeContactId?.trim() || null;
  const out: UnsyncedStayCandidate[] = [];
  for (const row of rows) {
    if (exclude && row.member_contact_id?.trim() === exclude) continue;
    const displayName = stayDisplayName(row);
    if (!nameTokensMatch(displayName, name)) continue;
    const checkIn = toDateOnlyStr(row.check_in_date);
    const checkOut = toDateOnlyStr(row.check_out_date);
    if (!reservationCoversSession(checkIn, checkOut, input.session)) continue;
    out.push({
      id: row.id,
      checkInDate: checkIn,
      checkOutDate: checkOut,
      status: row.status,
      invoiceNumber: row.invoice_number,
      displayName,
      siteName: row.site_name,
      reservationType: row.reservation_type,
      memberNumber: row.member_number,
      memberContactId: row.member_contact_id,
    });
  }
  return out;
}

async function findNearMissStaysForMember(input: {
  contactId: string;
  memberNumber: string | null;
  session: StantonDetectorTrainingSession;
}): Promise<NearMissStay[]> {
  if (!hasDb() || !sql) return [];
  const memberNumber = input.memberNumber?.trim() || null;
  const rows = (await sql`
    SELECT r.id, r.check_in_date, r.check_out_date, r.status, r.invoice_number, s.name AS site_name
    FROM camp_reservations r
    LEFT JOIN camp_sites s ON s.id = r.site_id
    WHERE r.camp_slug = ${STANTON_DETECTOR_TRAINING_CAMP_SLUG}
      AND r.status IN ('reserved', 'confirmed', 'checked_in', 'pending')
      AND (
        r.member_contact_id = ${input.contactId}
        OR (${memberNumber}::text IS NOT NULL AND r.member_number = ${memberNumber})
      )
    ORDER BY r.check_out_date DESC
    LIMIT 5
  `) as {
    id: string;
    check_in_date: string | Date;
    check_out_date: string | Date;
    status: string;
    invoice_number: string | null;
    site_name: string | null;
  }[];

  return rows
    .map((row) => {
      const checkIn = toDateOnlyStr(row.check_in_date);
      const checkOut = toDateOnlyStr(row.check_out_date);
      return {
        id: row.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        status: row.status,
        invoiceNumber: row.invoice_number,
        siteName: row.site_name,
      };
    })
    .filter((r) => !reservationCoversSession(r.checkInDate, r.checkOutDate, input.session));
}

/**
 * Staff covering-stay lookup: contact/number first, then a single clear orphaned
 * name match (auto). Multiple / ambiguous matches are returned separately for staff pick.
 */
async function findCoveringStantonReservationForStaff(input: {
  contactId: string;
  memberNumber: string | null;
  displayName: string;
  session: StantonDetectorTrainingSession;
}): Promise<CoveringStantonReservation | null> {
  const direct = await findCoveringStantonReservation({
    contactId: input.contactId,
    memberNumber: input.memberNumber,
    session: input.session,
  });
  if (direct) return direct;

  const candidates = await findUnsyncedCoveringStayCandidates({
    displayName: input.displayName,
    session: input.session,
    excludeContactId: input.contactId,
  });
  if (candidates.length === 1) {
    const only = candidates[0]!;
    return {
      id: only.id,
      checkInDate: only.checkInDate,
      checkOutDate: only.checkOutDate,
      status: only.status,
      invoiceNumber: only.invoiceNumber,
    };
  }
  return null;
}

async function linkReservationToMember(input: {
  reservationId: string;
  contactId: string;
  memberNumber: string;
  memberDisplayName: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!hasDb() || !sql) return { ok: false, error: "Database not available" };
  const rows = (await sql`
    SELECT id, reservation_type, member_contact_id, status, check_in_date, check_out_date
    FROM camp_reservations
    WHERE id = ${input.reservationId}
      AND camp_slug = ${STANTON_DETECTOR_TRAINING_CAMP_SLUG}
    LIMIT 1
  `) as {
    id: string;
    reservation_type: string;
    member_contact_id: string | null;
    status: string;
    check_in_date: string | Date;
    check_out_date: string | Date;
  }[];
  const row = rows[0];
  if (!row) return { ok: false, error: "Reservation not found" };
  if (!["reserved", "confirmed", "checked_in", "pending"].includes(row.status)) {
    return { ok: false, error: "That reservation is not active" };
  }
  const existingContact = row.member_contact_id?.trim() || "";
  if (existingContact && existingContact !== input.contactId) {
    return { ok: false, error: "That stay is already linked to a different Salesforce contact" };
  }

  await sql`
    UPDATE camp_reservations
    SET
      reservation_type = 'member',
      member_contact_id = ${input.contactId},
      member_number = ${input.memberNumber},
      member_display_name = COALESCE(NULLIF(TRIM(member_display_name), ''), ${input.memberDisplayName}),
      updated_at = NOW()
    WHERE id = ${input.reservationId}
  `;
  return { ok: true };
}

export type StaffRegisterResult =
  | {
      ok: true;
      status: "registered" | "waitlist";
      waitlistPosition: number | null;
      registrationId: string;
      memberName: string;
      memberNumber: string;
    }
  | {
      ok: false;
      error: string;
      code?: "needs_reservation" | "already_registered" | "session_closed" | "unavailable";
      memberName?: string;
      memberNumber?: string;
      unsyncedCandidates?: UnsyncedStayCandidate[];
      nearMissStays?: NearMissStay[];
    };

async function insertStaffTrainingRegistration(input: {
  sessionId: string;
  session: StantonDetectorTrainingSession;
  contactId: string;
  memberNumber: string;
  memberName: string;
  memberEmail: string | null;
  campReservationId: string;
}): Promise<StaffRegisterResult> {
  const { registered, waitlist } = await countSessionRegistrations(input.sessionId);
  const status: "registered" | "waitlist" =
    registered < input.session.capacity ? "registered" : "waitlist";
  const waitlistPosition = status === "waitlist" ? waitlist + 1 : null;

  try {
    const rows = (await sql!`
      INSERT INTO stanton_detector_training_registrations (
        session_id, member_contact_id, member_number, member_name, member_email,
        status, camp_reservation_id, waitlist_position
      ) VALUES (
        ${input.sessionId}, ${input.contactId}, ${input.memberNumber}, ${input.memberName},
        ${input.memberEmail}, ${status}, ${input.campReservationId}, ${waitlistPosition}
      )
      RETURNING id, status, waitlist_position
    `) as { id: string; status: "registered" | "waitlist"; waitlist_position: number | null }[];

    const row = rows[0];
    if (!row) return { ok: false, error: "Could not save registration.", code: "unavailable" };
    notifyDetectorTrainingStatus({
      email: input.memberEmail,
      memberName: input.memberName,
      kind: row.status === "waitlist" ? "waitlist" : "confirmed",
      session: input.session,
      waitlistPosition: row.waitlist_position,
    });
    return {
      ok: true,
      status: row.status,
      waitlistPosition: row.waitlist_position,
      registrationId: row.id,
      memberName: input.memberName,
      memberNumber: input.memberNumber,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("stanton_detector_training_active_member_uidx") || msg.toLowerCase().includes("unique")) {
      const again = await getMySessionRegistration(input.sessionId, input.contactId);
      if (again) {
        return {
          ok: true,
          status: again.status === "waitlist" ? "waitlist" : "registered",
          waitlistPosition: again.waitlistPosition,
          registrationId: again.id,
          memberName: input.memberName,
          memberNumber: input.memberNumber,
        };
      }
    }
    console.error("[stanton-detector-training] staff register failed:", e);
    return { ok: false, error: "Could not complete signup. Please try again.", code: "unavailable" };
  }
}

/**
 * Caretaker / director add by member number. Requires a covering Stanton stay
 * (including a single clear orphaned name match). When no stay links, returns
 * unsynced name matches and/or near-miss stays for staff to act on.
 */
export async function staffRegisterByMemberNumber(
  sessionId: string,
  memberNumberRaw: string
): Promise<StaffRegisterResult> {
  const session = getStantonDetectorTrainingSession(sessionId);
  if (!session || session.status !== "announced") {
    return { ok: false, error: "That session is not open for signup.", code: "session_closed" };
  }
  if (!hasDb() || !sql) {
    return { ok: false, error: "Registration is temporarily unavailable.", code: "unavailable" };
  }

  const memberNumber = memberNumberRaw.trim();
  if (!/^\d{4,}$/.test(memberNumber)) {
    return { ok: false, error: "Enter a valid member number.", code: "unavailable" };
  }

  const member = await lookupMember(memberNumber);
  if (!member.valid || !member.contactId) {
    return { ok: false, error: member.error ?? "Member number not found.", code: "unavailable" };
  }

  const memberName =
    [member.firstName, member.lastName]
      .filter(Boolean)
      .map((p) => p!.charAt(0).toUpperCase() + p!.slice(1).toLowerCase())
      .join(" ")
      .trim() || `Member #${memberNumber}`;

  const existing = await getMySessionRegistration(sessionId, member.contactId);
  if (existing) {
    return {
      ok: true,
      status: existing.status === "waitlist" ? "waitlist" : "registered",
      waitlistPosition: existing.waitlistPosition,
      registrationId: existing.id,
      memberName,
      memberNumber,
    };
  }

  const covering = await findCoveringStantonReservationForStaff({
    contactId: member.contactId,
    memberNumber,
    displayName: memberName,
    session,
  });
  if (!covering) {
    const [unsyncedCandidates, nearMissStays] = await Promise.all([
      findUnsyncedCoveringStayCandidates({
        displayName: memberName,
        session,
        excludeContactId: member.contactId,
      }),
      findNearMissStaysForMember({
        contactId: member.contactId,
        memberNumber,
        session,
      }),
    ]);

    let error = `${memberName} (#${memberNumber}) needs a Stanton stay covering ${session.label} before you can add them.`;
    if (nearMissStays.length > 0) {
      const miss = nearMissStays[0]!;
      error = `${memberName} (#${memberNumber}) has a Stanton stay ${miss.checkInDate} → ${miss.checkOutDate}${
        miss.invoiceNumber ? ` (${miss.invoiceNumber})` : ""
      }, but it does not cover ${session.label} (need check-out on or after ${session.checkOutOnOrAfter}). Extend the stay, then add them.`;
    } else if (unsyncedCandidates.length > 0) {
      error = `${memberName} (#${memberNumber}) has no Salesforce-linked covering stay. Pick an unsynced stay below to link and add.`;
    }

    return {
      ok: false,
      error,
      code: "needs_reservation",
      memberName,
      memberNumber,
      unsyncedCandidates,
      nearMissStays,
    };
  }

  // Backfill orphaned seasonal stays so self-serve Check Again works later
  await sql`
    UPDATE camp_reservations
    SET
      member_number = COALESCE(NULLIF(TRIM(member_number), ''), ${memberNumber}),
      member_contact_id = COALESCE(NULLIF(TRIM(member_contact_id), ''), ${member.contactId}),
      member_display_name = COALESCE(NULLIF(TRIM(member_display_name), ''), ${memberName}),
      reservation_type = 'member',
      updated_at = NOW()
    WHERE id = ${covering.id}
  `;

  return insertStaffTrainingRegistration({
    sessionId,
    session,
    contactId: member.contactId,
    memberNumber,
    memberName,
    memberEmail: member.email ?? null,
    campReservationId: covering.id,
  });
}

/**
 * Staff: link a chosen covering reservation to the member (SF sync) and register.
 */
export async function staffRegisterWithReservation(
  sessionId: string,
  memberNumberRaw: string,
  reservationIdRaw: string
): Promise<StaffRegisterResult> {
  const session = getStantonDetectorTrainingSession(sessionId);
  if (!session || session.status !== "announced") {
    return { ok: false, error: "That session is not open for signup.", code: "session_closed" };
  }
  if (!hasDb() || !sql) {
    return { ok: false, error: "Registration is temporarily unavailable.", code: "unavailable" };
  }

  const memberNumber = memberNumberRaw.trim();
  const reservationId = reservationIdRaw.trim();
  if (!/^\d{4,}$/.test(memberNumber) || !reservationId) {
    return { ok: false, error: "Member number and reservation are required.", code: "unavailable" };
  }

  const member = await lookupMember(memberNumber);
  if (!member.valid || !member.contactId) {
    return { ok: false, error: member.error ?? "Member number not found.", code: "unavailable" };
  }

  const memberName =
    [member.firstName, member.lastName]
      .filter(Boolean)
      .map((p) => p!.charAt(0).toUpperCase() + p!.slice(1).toLowerCase())
      .join(" ")
      .trim() || `Member #${memberNumber}`;

  const existing = await getMySessionRegistration(sessionId, member.contactId);
  if (existing) {
    return {
      ok: true,
      status: existing.status === "waitlist" ? "waitlist" : "registered",
      waitlistPosition: existing.waitlistPosition,
      registrationId: existing.id,
      memberName,
      memberNumber,
    };
  }

  const stayRows = (await sql`
    SELECT id, check_in_date, check_out_date, status
    FROM camp_reservations
    WHERE id = ${reservationId}
      AND camp_slug = ${STANTON_DETECTOR_TRAINING_CAMP_SLUG}
    LIMIT 1
  `) as {
    id: string;
    check_in_date: string | Date;
    check_out_date: string | Date;
    status: string;
  }[];
  const stay = stayRows[0];
  if (!stay) return { ok: false, error: "Reservation not found.", code: "unavailable" };
  const checkIn = toDateOnlyStr(stay.check_in_date);
  const checkOut = toDateOnlyStr(stay.check_out_date);
  if (!reservationCoversSession(checkIn, checkOut, session)) {
    return {
      ok: false,
      error: `That stay (${checkIn} → ${checkOut}) does not cover ${session.label}.`,
      code: "needs_reservation",
      memberName,
      memberNumber,
    };
  }

  const linked = await linkReservationToMember({
    reservationId,
    contactId: member.contactId,
    memberNumber,
    memberDisplayName: memberName,
  });
  if (!linked.ok) {
    return { ok: false, error: linked.error, code: "unavailable", memberName, memberNumber };
  }

  return insertStaffTrainingRegistration({
    sessionId,
    session,
    contactId: member.contactId,
    memberNumber,
    memberName,
    memberEmail: member.email ?? null,
    campReservationId: reservationId,
  });
}

export async function cancelStantonDetectorTrainingRegistration(
  sessionId: string,
  ctx: StantonDetectorTrainingMemberContext
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!hasDb() || !sql) return { ok: false, error: "Unavailable right now." };
  await sql`
    UPDATE stanton_detector_training_registrations
    SET status = 'cancelled', cancelled_at = NOW(), updated_at = NOW(), waitlist_position = NULL
    WHERE session_id = ${sessionId}
      AND member_contact_id = ${ctx.member.contactId}
      AND status IN ('registered', 'waitlist')
  `;
  // Promote earliest waitlist into a registered seat if a registered seat opened.
  const { registered } = await countSessionRegistrations(sessionId);
  const session = getStantonDetectorTrainingSession(sessionId);
  if (session && registered < session.capacity) {
    const promoted = (await sql`
      UPDATE stanton_detector_training_registrations
      SET status = 'registered', waitlist_position = NULL, updated_at = NOW()
      WHERE id = (
        SELECT id FROM stanton_detector_training_registrations
        WHERE session_id = ${sessionId} AND status = 'waitlist'
        ORDER BY created_at ASC
        LIMIT 1
      )
      RETURNING member_email, member_name
    `) as { member_email: string | null; member_name: string | null }[];
    const row = promoted[0];
    if (row) {
      notifyDetectorTrainingStatus({
        email: row.member_email,
        memberName: row.member_name?.trim() || "Member",
        kind: "promoted",
        session,
      });
    }
  }
  return { ok: true };
}
