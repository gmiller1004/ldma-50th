import { NextRequest, NextResponse } from "next/server";
import { getCaretakerAccess } from "@/lib/caretaker-auth";
import { hasDb } from "@/lib/db";
import {
  STANTON_DETECTOR_TRAINING_CAMP_SLUG,
  STANTON_DETECTOR_TRAINING_SESSIONS,
  getStantonDetectorTrainingSession,
  upcomingStantonDetectorTrainingSessions,
} from "@/lib/stanton-detector-training";
import { buildStantonDetectorTrainingRosterCsv } from "@/lib/stanton-detector-training-roster-export";
import {
  countSessionRegistrations,
  listSessionRegistrationsForStaff,
  staffRegisterByMemberNumber,
  staffRegisterWithReservation,
  staffSetPlusOne,
} from "@/lib/stanton-detector-training-server";

async function rosterPayload(sessionId: string) {
  const session = getStantonDetectorTrainingSession(sessionId);
  const [registrations, counts] = await Promise.all([
    listSessionRegistrationsForStaff(sessionId),
    countSessionRegistrations(sessionId),
  ]);
  return {
    session,
    sessions: STANTON_DETECTOR_TRAINING_SESSIONS,
    registeredCount: counts.registered,
    registeredPeople: counts.registeredPeople,
    plusOneCount: counts.plusOneCount,
    waitlistCount: counts.waitlist,
    spotsRemaining: session ? Math.max(0, session.capacity - counts.registered) : 0,
    registrations,
  };
}

/** Stanton caretaker or any director may manage the detector training roster. */
async function requireStantonStaffAccess() {
  const access = await getCaretakerAccess();
  if (!access) return { error: NextResponse.json({ error: "Caretaker access required" }, { status: 403 }) };
  if (access.mode === "admin") return { access };
  if (access.mode === "camp" && access.campSlug === STANTON_DETECTOR_TRAINING_CAMP_SLUG) {
    return { access };
  }
  return {
    error: NextResponse.json(
      { error: "Detector training roster is only available for Stanton caretakers and directors." },
      { status: 403 }
    ),
  };
}

/**
 * GET /api/members/caretaker/stanton-detector-training?sessionId=2026-12-28
 * Roster + counts for a session (defaults to next announced session).
 * Add format=csv for a downloadable participant export.
 */
export async function GET(request: NextRequest) {
  const gated = await requireStantonStaffAccess();
  if ("error" in gated && gated.error) return gated.error;
  if (!hasDb()) {
    return NextResponse.json({ error: "Database not available" }, { status: 503 });
  }

  const requested = request.nextUrl.searchParams.get("sessionId")?.trim() || "";
  const fallback = upcomingStantonDetectorTrainingSessions()[0] ?? STANTON_DETECTOR_TRAINING_SESSIONS[0];
  const session = getStantonDetectorTrainingSession(requested) ?? fallback;
  if (!session) {
    return NextResponse.json({ error: "No training sessions configured" }, { status: 404 });
  }

  const payload = await rosterPayload(session.id);
  const format = request.nextUrl.searchParams.get("format")?.trim().toLowerCase();
  if (format === "csv") {
    const csv = buildStantonDetectorTrainingRosterCsv({
      session: payload.session!,
      registrations: payload.registrations,
      registeredCount: payload.registeredCount,
      registeredPeople: payload.registeredPeople ?? payload.registeredCount,
      plusOneCount: payload.plusOneCount ?? 0,
      waitlistCount: payload.waitlistCount,
      spotsRemaining: payload.spotsRemaining,
    });
    const filename = `stanton-detector-training-${session.id}.csv`;
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json(payload);
}

/**
 * POST /api/members/caretaker/stanton-detector-training
 * Body: { action: "add", sessionId, memberNumber }
 *    or { action: "add_with_reservation", sessionId, memberNumber, reservationId }
 *    or { action: "set_plus_one", sessionId, registrationId, plusOne }
 */
export async function POST(request: NextRequest) {
  const gated = await requireStantonStaffAccess();
  if ("error" in gated && gated.error) return gated.error;
  if (!hasDb()) {
    return NextResponse.json({ error: "Database not available" }, { status: 503 });
  }

  let body: {
    action?: string;
    sessionId?: string;
    memberNumber?: string;
    reservationId?: string;
    registrationId?: string;
    plusOne?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  if (!sessionId) {
    return NextResponse.json({ error: "sessionId required" }, { status: 400 });
  }

  if (body.action === "set_plus_one") {
    const registrationId =
      typeof body.registrationId === "string" ? body.registrationId.trim() : "";
    if (!registrationId || typeof body.plusOne !== "boolean") {
      return NextResponse.json(
        { error: "registrationId and plusOne (boolean) required" },
        { status: 400 }
      );
    }
    const result = await staffSetPlusOne(sessionId, registrationId, body.plusOne);
    if (!result.ok) {
      const status = result.code === "full" ? 409 : result.code === "not_found" ? 404 : 400;
      return NextResponse.json({ error: result.error, code: result.code }, { status });
    }
    return NextResponse.json({ ok: true, ...(await rosterPayload(sessionId)) });
  }

  const memberNumber = typeof body.memberNumber === "string" ? body.memberNumber.trim() : "";
  if (!memberNumber) {
    return NextResponse.json({ error: "memberNumber required" }, { status: 400 });
  }

  let result;
  if (body.action === "add") {
    result = await staffRegisterByMemberNumber(sessionId, memberNumber);
  } else if (body.action === "add_with_reservation") {
    const reservationId = typeof body.reservationId === "string" ? body.reservationId.trim() : "";
    if (!reservationId) {
      return NextResponse.json({ error: "reservationId required" }, { status: 400 });
    }
    result = await staffRegisterWithReservation(sessionId, memberNumber, reservationId);
  } else {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  if (!result.ok) {
    const status =
      result.code === "needs_reservation" ? 409 : result.code === "session_closed" ? 400 : 400;
    return NextResponse.json(
      {
        error: result.error,
        code: result.code,
        memberName: result.memberName,
        memberNumber: result.memberNumber,
        unsyncedCandidates: result.unsyncedCandidates ?? [],
        nearMissStays: result.nearMissStays ?? [],
      },
      { status }
    );
  }

  return NextResponse.json({
    ok: true,
    status: result.status,
    waitlistPosition: result.waitlistPosition,
    registrationId: result.registrationId,
    memberName: result.memberName,
    memberNumber: result.memberNumber,
    ...(await rosterPayload(sessionId)),
  });
}
