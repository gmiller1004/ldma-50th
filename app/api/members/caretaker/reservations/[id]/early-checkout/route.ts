import { NextRequest, NextResponse } from "next/server";
import { getCaretakerWriteContextFromRequest } from "@/lib/caretaker-auth";
import { campUsesReservations } from "@/lib/reservation-camps";
import { executeEarlyCheckout } from "@/lib/early-checkout";

/**
 * POST /api/members/caretaker/reservations/[id]/early-checkout
 * End stay early (shorten check-out). Optional custom refund capped by unused nights and net paid.
 * Body: {
 *   newCheckOutDate: string,
 *   issueRefund?: boolean,
 *   refundCents?: number,
 *   cashRefundHandedBack?: boolean
 * }
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const caretaker = await getCaretakerWriteContextFromRequest(request);
    if (!caretaker) {
      return NextResponse.json({ error: "Caretaker access required" }, { status: 403 });
    }
    if (!campUsesReservations(caretaker.campSlug)) {
      return NextResponse.json({ error: "Reservation system not available for this camp" }, { status: 403 });
    }

    const { id } = await params;
    let body: {
      newCheckOutDate?: string;
      issueRefund?: boolean;
      refundCents?: number;
      cashRefundHandedBack?: boolean;
    };
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const newCheckOutDate =
      typeof body.newCheckOutDate === "string" ? body.newCheckOutDate.trim().slice(0, 10) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newCheckOutDate)) {
      return NextResponse.json({ error: "newCheckOutDate required (YYYY-MM-DD)" }, { status: 400 });
    }

    const result = await executeEarlyCheckout({
      reservationId: id,
      campSlug: caretaker.campSlug,
      createdByContactId: caretaker.contactId,
      newCheckOutDate,
      issueRefund: body.issueRefund === true,
      refundCents: typeof body.refundCents === "number" ? body.refundCents : undefined,
      cashRefundHandedBack: body.cashRefundHandedBack === true,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    return NextResponse.json({
      ok: true,
      preview: result.preview,
      refundedCents: result.refundedCents,
      stripeRefundCents: result.stripeRefundCents,
      cashRefundCents: result.cashRefundCents,
    });
  } catch (e) {
    console.error("[caretaker] early-checkout error:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Early checkout failed" },
      { status: 500 }
    );
  }
}
