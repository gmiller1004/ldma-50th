import { NextRequest, NextResponse } from "next/server";
import {
  getStantonDetectorTrainingSession,
  upcomingStantonDetectorTrainingSessions,
} from "@/lib/stanton-detector-training";
import {
  cancelStantonDetectorTrainingRegistration,
  getSessionSignupSnapshot,
  getStantonDetectorTrainingAvailability,
  getStantonDetectorTrainingMemberContext,
  registerForStantonDetectorTraining,
} from "@/lib/stanton-detector-training-server";

/**
 * GET /api/members/stanton-detector-training?sessionId=2026-12-28
 * Snapshot for the logged-in member (counts, covering reservation, own registration).
 * Without sessionId, returns upcoming announced sessions + seat counts per session.
 */
export async function GET(request: NextRequest) {
  const ctx = await getStantonDetectorTrainingMemberContext();
  if (!ctx) return NextResponse.json({ error: "Please log in to your member account." }, { status: 401 });

  const sessionId = request.nextUrl.searchParams.get("sessionId")?.trim();
  if (!sessionId) {
    const sessions = upcomingStantonDetectorTrainingSessions();
    return NextResponse.json({
      memberName: ctx.memberName,
      sessions,
      availability: await getStantonDetectorTrainingAvailability(sessions),
    });
  }

  const snap = await getSessionSignupSnapshot(sessionId, ctx);
  if ("error" in snap) return NextResponse.json({ error: snap.error }, { status: 400 });
  return NextResponse.json({
    memberName: ctx.memberName,
    ...snap,
  });
}

/**
 * POST /api/members/stanton-detector-training
 * Body: { sessionId, action?: "register" | "cancel" }
 */
export async function POST(request: NextRequest) {
  const ctx = await getStantonDetectorTrainingMemberContext();
  if (!ctx) return NextResponse.json({ error: "Please log in to your member account." }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { sessionId?: unknown; action?: unknown };
  const sessionId = typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  const action = body.action === "cancel" ? "cancel" : "register";
  if (!sessionId || !getStantonDetectorTrainingSession(sessionId)) {
    return NextResponse.json({ error: "Choose a valid session." }, { status: 400 });
  }

  if (action === "cancel") {
    const result = await cancelStantonDetectorTrainingRegistration(sessionId, ctx);
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
    const snap = await getSessionSignupSnapshot(sessionId, ctx);
    return NextResponse.json({ ok: true, cancelled: true, snapshot: "error" in snap ? null : snap });
  }

  const result = await registerForStantonDetectorTraining(sessionId, ctx);
  if (!result.ok) {
    const status = result.code === "needs_reservation" ? 409 : 400;
    return NextResponse.json({ error: result.error, code: result.code }, { status });
  }
  const snap = await getSessionSignupSnapshot(sessionId, ctx);
  return NextResponse.json({
    ok: true,
    status: result.status,
    waitlistPosition: result.waitlistPosition,
    registrationId: result.registrationId,
    snapshot: "error" in snap ? null : snap,
  });
}
