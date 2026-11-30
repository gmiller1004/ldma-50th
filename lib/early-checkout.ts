/**
 * Early checkout: shorten check-out date so the site frees for re-rent,
 * with an optional custom refund capped by unused stay value and net paid.
 */

import { sql, hasDb } from "@/lib/db";
import { reservationBillingMode } from "@/lib/camp-billing-mode";
import {
  getReservationBalance,
  siteRatesFromRow,
  syncBillingPeriodsForReservation,
  applyPaymentsToExistingPeriods,
} from "@/lib/reservation-billing";
import { countNights, toDateOnlyStr } from "@/lib/reservation-dates";
import { computeStayPricing } from "@/lib/reservation-pricing";
import {
  allocateRefundSplit,
  getReservationSiteFeeTotals,
  refundReservationSiteFees,
} from "@/lib/reservation-refund";
import { maxEarlyCheckoutRefundCents } from "@/lib/early-checkout-shared";

export { defaultEarlyCheckoutDate, maxEarlyCheckoutRefundCents } from "@/lib/early-checkout-shared";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type EarlyCheckoutPreview = {
  reservationId: string;
  checkInDate: string;
  currentCheckOutDate: string;
  newCheckOutDate: string;
  currentNights: number;
  newNights: number;
  remainingNights: number;
  currentTotalCents: number;
  newTotalCents: number;
  unusedStayValueCents: number;
  netPaidCents: number;
  maxRefundableCents: number;
  suggestedRefundCents: number;
  cardPaidCents: number;
  cardRefundedCents: number;
  refundBreakdown: { stripeRefundCents: number; cashRefundCents: number };
};

function clampRefundCents(requested: number, maxRefundable: number): number {
  if (!Number.isFinite(requested) || requested <= 0) return 0;
  return Math.min(Math.max(0, Math.round(requested)), Math.max(0, maxRefundable));
}

export async function buildEarlyCheckoutPreview(
  reservationId: string,
  campSlug: string,
  newCheckOutDate: string
): Promise<{ ok: true; preview: EarlyCheckoutPreview } | { ok: false; error: string }> {
  if (!hasDb() || !sql) return { ok: false, error: "Database not available" };
  if (!DATE_REGEX.test(newCheckOutDate)) {
    return { ok: false, error: "newCheckOutDate required (YYYY-MM-DD)" };
  }

  const rows = await sql`
    SELECT r.id, r.check_in_date, r.check_out_date, r.nights, r.reservation_type, r.status,
           r.amount_override_cents, r.price_override_flag, r.billing_mode,
           s.member_rate_daily, s.member_rate_monthly, s.non_member_rate_daily
    FROM camp_reservations r
    JOIN camp_sites s ON s.id = r.site_id
    WHERE r.id = ${reservationId} AND r.camp_slug = ${campSlug}
    LIMIT 1
  `;
  const res = (Array.isArray(rows) ? rows[0] : undefined) as
    | {
        id: string;
        check_in_date: string | Date;
        check_out_date: string | Date;
        nights: number;
        reservation_type: string;
        status: string;
        amount_override_cents: number | null;
        price_override_flag: boolean | null;
        billing_mode: string | null;
        member_rate_daily: number | string | null;
        member_rate_monthly: number | string | null;
        non_member_rate_daily: number | string | null;
      }
    | undefined;
  if (!res) return { ok: false, error: "Reservation not found" };
  if (res.status === "cancelled") return { ok: false, error: "Reservation is cancelled" };

  const checkInDate = toDateOnlyStr(res.check_in_date);
  const currentCheckOutDate = toDateOnlyStr(res.check_out_date);
  if (!(checkInDate < newCheckOutDate && newCheckOutDate < currentCheckOutDate)) {
    return {
      ok: false,
      error: "Check-out must be after check-in and before the current check-out date",
    };
  }

  const isMember = res.reservation_type === "member";
  const rates = siteRatesFromRow(res);
  const billingMode = reservationBillingMode(res.billing_mode);
  const currentBalance = await getReservationBalance(reservationId);
  const proposedPricing = computeStayPricing({
    checkInDate,
    checkOutDate: newCheckOutDate,
    isMember,
    rates,
    billingMode,
  });
  const currentTotalCents = currentBalance.totalDueCents;
  const newTotalCents = proposedPricing.totalCents;
  const unusedStayValueCents = Math.max(0, currentTotalCents - newTotalCents);
  const totals = await getReservationSiteFeeTotals(reservationId);
  const maxRefundableCents = maxEarlyCheckoutRefundCents({
    unusedStayValueCents,
    netPaidCents: totals.netPaidCents,
  });
  const suggestedRefundCents = maxRefundableCents;
  const { stripeRefundCents, cashRefundCents } = allocateRefundSplit(
    suggestedRefundCents,
    totals.cardPaidCents,
    totals.cardRefundedCents
  );
  const newNights = countNights(checkInDate, newCheckOutDate);
  const currentNights = countNights(checkInDate, currentCheckOutDate);

  return {
    ok: true,
    preview: {
      reservationId,
      checkInDate,
      currentCheckOutDate,
      newCheckOutDate,
      currentNights,
      newNights,
      remainingNights: Math.max(0, currentNights - newNights),
      currentTotalCents,
      newTotalCents,
      unusedStayValueCents,
      netPaidCents: totals.netPaidCents,
      maxRefundableCents,
      suggestedRefundCents,
      cardPaidCents: totals.cardPaidCents,
      cardRefundedCents: totals.cardRefundedCents,
      refundBreakdown: { stripeRefundCents, cashRefundCents },
    },
  };
}

export async function executeEarlyCheckout(input: {
  reservationId: string;
  campSlug: string;
  createdByContactId: string;
  newCheckOutDate: string;
  issueRefund: boolean;
  refundCents?: number;
  cashRefundHandedBack?: boolean;
}): Promise<
  | {
      ok: true;
      preview: EarlyCheckoutPreview;
      refundedCents: number;
      stripeRefundCents: number;
      cashRefundCents: number;
    }
  | { ok: false; error: string }
> {
  if (!hasDb() || !sql) return { ok: false, error: "Database not available" };

  const previewResult = await buildEarlyCheckoutPreview(
    input.reservationId,
    input.campSlug,
    input.newCheckOutDate
  );
  if (!previewResult.ok) return previewResult;
  const preview = previewResult.preview;

  const rows = await sql`
    SELECT r.id, r.site_id, r.reservation_type, r.billing_mode,
           s.member_rate_daily, s.member_rate_monthly, s.non_member_rate_daily
    FROM camp_reservations r
    JOIN camp_sites s ON s.id = r.site_id
    WHERE r.id = ${input.reservationId} AND r.camp_slug = ${input.campSlug}
    LIMIT 1
  `;
  const res = (Array.isArray(rows) ? rows[0] : undefined) as
    | {
        id: string;
        site_id: string;
        reservation_type: string;
        billing_mode: string | null;
        member_rate_daily: number | string | null;
        member_rate_monthly: number | string | null;
        non_member_rate_daily: number | string | null;
      }
    | undefined;
  if (!res) return { ok: false, error: "Reservation not found" };

  const overlap = await sql`
    SELECT id FROM camp_reservations
    WHERE site_id = ${res.site_id}
      AND id != ${input.reservationId}
      AND status != 'cancelled'
      AND check_in_date < ${preview.newCheckOutDate}::date
      AND check_out_date > ${preview.checkInDate}::date
    LIMIT 1
  `;
  if (Array.isArray(overlap) && overlap.length > 0) {
    return { ok: false, error: "Site is not available for the shortened dates" };
  }

  const isMember = res.reservation_type === "member";
  const rates = siteRatesFromRow(res);
  const billingMode = reservationBillingMode(res.billing_mode);
  const priced = computeStayPricing({
    checkInDate: preview.checkInDate,
    checkOutDate: preview.newCheckOutDate,
    isMember,
    rates,
    billingMode,
  });

  await sql`
    UPDATE camp_reservations
    SET check_out_date = ${preview.newCheckOutDate},
        nights = ${preview.newNights},
        calculated_total_cents = ${priced.totalCents},
        amount_override_cents = NULL,
        override_reason = NULL,
        price_override_flag = false,
        updated_at = NOW()
    WHERE id = ${input.reservationId}
  `;

  await syncBillingPeriodsForReservation({
    reservationId: input.reservationId,
    checkInDate: preview.checkInDate,
    checkOutDate: preview.newCheckOutDate,
    isMember,
    rates,
    billingMode,
    effectiveTotalCents: priced.totalCents,
  });

  let refundedCents = 0;
  let stripeRefundCents = 0;
  let cashRefundCents = 0;

  if (input.issueRefund) {
    const requested =
      typeof input.refundCents === "number" ? input.refundCents : preview.maxRefundableCents;
    const refundCents = clampRefundCents(requested, preview.maxRefundableCents);
    if (refundCents > 0) {
      const refund = await refundReservationSiteFees({
        reservationId: input.reservationId,
        campSlug: input.campSlug,
        createdByContactId: input.createdByContactId,
        refundCents,
        cashRefundHandedBack: input.cashRefundHandedBack === true,
      });
      if (!refund.ok) {
        return {
          ok: false,
          error: `Check-out dates were updated, but the refund failed: ${refund.error}`,
        };
      }
      refundedCents = refund.totalRefundedCents;
      stripeRefundCents = refund.stripeRefundCents;
      cashRefundCents = refund.cashRefundCents;
      await applyPaymentsToExistingPeriods(input.reservationId);
    }
  }

  return {
    ok: true,
    preview,
    refundedCents,
    stripeRefundCents,
    cashRefundCents,
  };
}
