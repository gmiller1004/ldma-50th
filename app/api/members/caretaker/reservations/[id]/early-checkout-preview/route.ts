import { NextRequest, NextResponse } from "next/server";
import { getCaretakerWriteContextFromRequest } from "@/lib/caretaker-auth";
import { campUsesReservations } from "@/lib/reservation-camps";
import { buildEarlyCheckoutPreview } from "@/lib/early-checkout";
import { defaultEarlyCheckoutDate } from "@/lib/early-checkout-shared";
import { toDateOnlyStr } from "@/lib/reservation-dates";
import { sql, hasDb } from "@/lib/db";

/**
 * GET /api/members/caretaker/reservations/[id]/early-checkout-preview?newCheckOutDate=YYYY-MM-DD
 * Preview shortening a stay for early departure (optional refund caps).
 */
export async function GET(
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
    if (!hasDb() || !sql) {
      return NextResponse.json({ error: "Database not available" }, { status: 503 });
    }

    const { id } = await params;
    let newCheckOutDate = request.nextUrl.searchParams.get("newCheckOutDate")?.trim() ?? "";

    if (!newCheckOutDate) {
      const rows = await sql`
        SELECT check_in_date, check_out_date
        FROM camp_reservations
        WHERE id = ${id} AND camp_slug = ${caretaker.campSlug}
        LIMIT 1
      `;
      const row = (Array.isArray(rows) ? rows[0] : undefined) as
        | { check_in_date: string | Date; check_out_date: string | Date }
        | undefined;
      if (!row) return NextResponse.json({ error: "Reservation not found" }, { status: 404 });
      const def = defaultEarlyCheckoutDate(
        caretaker.campSlug,
        toDateOnlyStr(row.check_in_date),
        toDateOnlyStr(row.check_out_date)
      );
      if (!def) {
        return NextResponse.json(
          { error: "This reservation has no remaining nights to check out early" },
          { status: 400 }
        );
      }
      newCheckOutDate = def;
    }

    const result = await buildEarlyCheckoutPreview(id, caretaker.campSlug, newCheckOutDate);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ preview: result.preview });
  } catch (e) {
    console.error("[caretaker] early-checkout-preview error:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not preview early checkout" },
      { status: 500 }
    );
  }
}
