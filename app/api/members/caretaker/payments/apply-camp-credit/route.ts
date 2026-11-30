import { NextRequest, NextResponse } from "next/server";
import { getCaretakerWriteContext } from "@/lib/caretaker-auth";
import { applyCampCreditToReservation } from "@/lib/camp-credit";
import { hasDb } from "@/lib/db";
import { campUsesReservations } from "@/lib/reservation-camps";

/**
 * POST /api/members/caretaker/payments/apply-camp-credit
 * Apply member camp credit to a reservation (caps at balance due and available credit).
 */
export async function POST(request: NextRequest) {
  let body: {
    reservationId?: string;
    amountCents?: number;
    recipientEmail?: string;
    recipientDisplayName?: string;
    campSlug?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const campSlugOverride = typeof body.campSlug === "string" ? body.campSlug.trim() : undefined;
  const caretaker = await getCaretakerWriteContext(campSlugOverride);
  if (!caretaker) {
    return NextResponse.json({ error: "Caretaker access required" }, { status: 403 });
  }
  if (!campUsesReservations(caretaker.campSlug)) {
    return NextResponse.json({ error: "Reservation system not available for this camp" }, { status: 403 });
  }
  if (!hasDb()) {
    return NextResponse.json({ error: "Database not available" }, { status: 503 });
  }

  const reservationId = typeof body.reservationId === "string" ? body.reservationId.trim() : "";
  if (!reservationId) {
    return NextResponse.json({ error: "reservationId required" }, { status: 400 });
  }

  const result = await applyCampCreditToReservation({
    reservationId,
    campSlug: caretaker.campSlug,
    amountCents: typeof body.amountCents === "number" ? body.amountCents : undefined,
    createdByContactId: caretaker.contactId,
    recipientEmail: typeof body.recipientEmail === "string" ? body.recipientEmail : undefined,
    recipientDisplayName:
      typeof body.recipientDisplayName === "string" ? body.recipientDisplayName : undefined,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    appliedCents: result.appliedCents,
    creditBalanceCents: result.creditBalanceCents,
    balanceDueCents: result.balanceDueCents,
    totalPaidCents: result.totalPaidCents,
    totalDueCents: result.totalDueCents,
    paymentId: result.paymentId,
  });
}
