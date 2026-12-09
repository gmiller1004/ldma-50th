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
  getStantonDetectorTrainingSession,
  type StantonDetectorTrainingRegistrationStatus,
  type StantonDetectorTrainingSession,
} from "@/lib/stanton-detector-training";

export type CoveringStantonReservation = {
  id: string;
  checkInDate: string;
  checkOutDate: string;
  status: string;
  invoiceNumber: string | null;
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
  return checkIn <= session.checkInOnOrBefore && checkOut >= session.checkOutOnOrAfter;
}

/** Find a non-cancelled Stanton reservation for this member that covers both session nights. */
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

  for (const row of rows) {
    const checkIn = toDateOnlyStr(row.check_in_date);
    const checkOut = toDateOnlyStr(row.check_out_date);
    if (reservationCoversSession(checkIn, checkOut, input.session)) {
      return {
        id: row.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        status: row.status,
        invoiceNumber: row.invoice_number,
      };
    }
  }
  return null;
}

export async function countSessionRegistrations(
  sessionId: string
): Promise<{ registered: number; waitlist: number }> {
  if (!hasDb() || !sql) return { registered: 0, waitlist: 0 };
  const rows = (await sql`
    SELECT status, COUNT(*)::int AS n
    FROM stanton_detector_training_registrations
    WHERE session_id = ${sessionId} AND status IN ('registered', 'waitlist')
    GROUP BY status
  `) as { status: string; n: number }[];
  let registered = 0;
  let waitlist = 0;
  for (const r of rows) {
    if (r.status === "registered") registered = r.n;
    if (r.status === "waitlist") waitlist = r.n;
  }
  return { registered, waitlist };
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
  campReservationId: string | null;
  coveringStayStatus: string | null;
  coveringCheckIn: string | null;
  coveringCheckOut: string | null;
  coveringSiteName: string | null;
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
    camp_reservation_id: string | null;
    created_at: string | Date;
    waitlist_position: number | null;
    covering_stay_status: string | null;
    covering_check_in: string | Date | null;
    covering_check_out: string | Date | null;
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
    campReservationId: row.camp_reservation_id,
    coveringStayStatus: row.covering_stay_status,
    coveringCheckIn: row.covering_check_in ? toDateOnlyStr(row.covering_check_in) : null,
    coveringCheckOut: row.covering_check_out ? toDateOnlyStr(row.covering_check_out) : null,
    coveringSiteName: row.covering_site_name,
    createdAt: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
  }));
}

/**
 * Staff covering-stay lookup: contact/number first, then orphaned seasonal stays
 * matching display name (common when imports left member ids blank).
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
  if (!hasDb() || !sql) return null;

  const name = input.displayName.trim();
  if (name.length < 3) return null;
  const lastToken = name.split(/\s+/).filter(Boolean).pop() ?? name;

  const rows = (await sql`
    SELECT id, check_in_date, check_out_date, status, invoice_number, member_display_name
    FROM camp_reservations
    WHERE camp_slug = ${STANTON_DETECTOR_TRAINING_CAMP_SLUG}
      AND status IN ('reserved', 'confirmed', 'checked_in', 'pending')
      AND (member_contact_id IS NULL OR TRIM(member_contact_id) = '')
      AND (member_number IS NULL OR TRIM(member_number) = '')
      AND member_display_name ILIKE ${"%" + lastToken + "%"}
    ORDER BY check_in_date ASC
  `) as {
    id: string;
    check_in_date: string | Date;
    check_out_date: string | Date;
    status: string;
    invoice_number: string | null;
    member_display_name: string | null;
  }[];

  const nameLower = name.toLowerCase();
  for (const row of rows) {
    const checkIn = toDateOnlyStr(row.check_in_date);
    const checkOut = toDateOnlyStr(row.check_out_date);
    if (!reservationCoversSession(checkIn, checkOut, input.session)) continue;
    const stayName = (row.member_display_name ?? "").toLowerCase();
    if (!stayName.includes(lastToken.toLowerCase())) continue;
    // Prefer stays that also share a first-name token when available
    const firstToken = nameLower.split(/\s+/).filter(Boolean)[0];
    if (firstToken && firstToken.length > 1 && !stayName.includes(firstToken) && rows.length > 1) {
      continue;
    }
    return {
      id: row.id,
      checkInDate: checkIn,
      checkOutDate: checkOut,
      status: row.status,
      invoiceNumber: row.invoice_number,
    };
  }
  return null;
}

/**
 * Caretaker / director add by member number. Requires a covering Stanton stay
 * (including orphaned stays matched by name). Backfills member ids on the stay.
 */
export async function staffRegisterByMemberNumber(
  sessionId: string,
  memberNumberRaw: string
): Promise<RegisterResult & { memberName?: string; memberNumber?: string }> {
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
    return {
      ok: false,
      error: `${memberName} (#${memberNumber}) needs a Stanton stay covering ${session.label} before you can add them.`,
      code: "needs_reservation",
    };
  }

  // Backfill orphaned seasonal stays so self-serve Check Again works later
  await sql`
    UPDATE camp_reservations
    SET
      member_number = COALESCE(NULLIF(TRIM(member_number), ''), ${memberNumber}),
      member_contact_id = COALESCE(NULLIF(TRIM(member_contact_id), ''), ${member.contactId}),
      updated_at = NOW()
    WHERE id = ${covering.id}
  `;

  const { registered, waitlist } = await countSessionRegistrations(sessionId);
  const status: "registered" | "waitlist" = registered < session.capacity ? "registered" : "waitlist";
  const waitlistPosition = status === "waitlist" ? waitlist + 1 : null;

  try {
    const rows = (await sql`
      INSERT INTO stanton_detector_training_registrations (
        session_id, member_contact_id, member_number, member_name, member_email,
        status, camp_reservation_id, waitlist_position
      ) VALUES (
        ${sessionId}, ${member.contactId}, ${memberNumber}, ${memberName},
        ${member.email ?? null}, ${status}, ${covering.id}, ${waitlistPosition}
      )
      RETURNING id, status, waitlist_position
    `) as { id: string; status: "registered" | "waitlist"; waitlist_position: number | null }[];

    const row = rows[0];
    if (!row) return { ok: false, error: "Could not save registration.", code: "unavailable" };
    return {
      ok: true,
      status: row.status,
      waitlistPosition: row.waitlist_position,
      registrationId: row.id,
      memberName,
      memberNumber,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg.includes("stanton_detector_training_active_member_uidx") || msg.toLowerCase().includes("unique")) {
      const again = await getMySessionRegistration(sessionId, member.contactId);
      if (again) {
        return {
          ok: true,
          status: again.status === "waitlist" ? "waitlist" : "registered",
          waitlistPosition: again.waitlistPosition,
          registrationId: again.id,
          memberName,
          memberNumber,
        };
      }
    }
    console.error("[stanton-detector-training] staff register failed:", e);
    return { ok: false, error: "Could not complete signup. Please try again.", code: "unavailable" };
  }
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
    await sql`
      UPDATE stanton_detector_training_registrations
      SET status = 'registered', waitlist_position = NULL, updated_at = NOW()
      WHERE id = (
        SELECT id FROM stanton_detector_training_registrations
        WHERE session_id = ${sessionId} AND status = 'waitlist'
        ORDER BY created_at ASC
        LIMIT 1
      )
    `;
  }
  return { ok: true };
}
