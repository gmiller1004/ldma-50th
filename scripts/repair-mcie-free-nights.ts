/**
 * Stanton: Robert Mcie — 14 free dry camping nights promo (per Kathy).
 * Free Nov 28–Dec 6; $150 covers Dec 7–31 (already paid); $150 due Jan 1.
 * Waives the Nov arrival stub so schedule is $150 × Dec–Mar = $600.
 *
 *   npx tsx --env-file=.env.local scripts/repair-mcie-free-nights.ts            (dry run)
 *   npx tsx --env-file=.env.local scripts/repair-mcie-free-nights.ts --execute
 */
import { sql } from "@/lib/db";
import { reservationBillingMode } from "@/lib/camp-billing-mode";
import {
  getReservationNetPaidCents,
  siteRatesFromRow,
  syncBillingPeriodsForReservation,
} from "@/lib/reservation-billing";
import { toDateOnlyStr } from "@/lib/reservation-dates";

const execute = process.argv.includes("--execute");
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const RESERVATION_ID = "6491e396-2f92-4d21-a4ba-e5a047756a83";
const OVERRIDE_CENTS = 60000; // Dec–Mar at $150/mo; Nov 28–Dec 6 free
const OVERRIDE_REASON =
  "14 free dry camping nights promo — free Nov 28–Dec 6; $150 covers Dec 7–31 (per Kathy)";

type Row = {
  id: string;
  site_code: string | null;
  site_name: string;
  member_display_name: string | null;
  guest_first_name: string | null;
  guest_last_name: string | null;
  reservation_type: string;
  status: string;
  check_in_date: string | Date;
  check_out_date: string | Date;
  nights: number;
  billing_mode: string | null;
  calculated_total_cents: number | null;
  amount_override_cents: number | null;
  override_reason: string | null;
  price_override_flag: boolean | null;
  invoice_number: string | null;
  member_rate_daily: number | string | null;
  member_rate_monthly: number | string | null;
  non_member_rate_daily: number | string | null;
};

async function main() {
  if (!sql) throw new Error("no db");

  const rows = (await sql`
    SELECT r.id, s.site_code, s.name AS site_name, r.member_display_name, r.guest_first_name, r.guest_last_name,
           r.reservation_type, r.status, r.check_in_date, r.check_out_date, r.nights, r.billing_mode,
           r.calculated_total_cents, r.amount_override_cents, r.override_reason, r.price_override_flag,
           r.invoice_number, s.member_rate_daily, s.member_rate_monthly, s.non_member_rate_daily
    FROM camp_reservations r JOIN camp_sites s ON s.id = r.site_id
    WHERE r.id = ${RESERVATION_ID}
  `) as Row[];

  if (rows.length !== 1) {
    throw new Error(`Expected Mcie reservation ${RESERVATION_ID}, found ${rows.length}`);
  }
  const r = rows[0];
  const name =
    r.member_display_name || [r.guest_first_name, r.guest_last_name].filter(Boolean).join(" ") || "?";
  const paid = await getReservationNetPaidCents(r.id);

  const periodsBefore = await sql`
    SELECT period_index, period_start, period_end, nights, amount_due_cents, amount_paid_cents, status, due_date
    FROM camp_billing_periods WHERE reservation_id = ${r.id} ORDER BY period_index
  `;

  console.log(
    `${r.id} · site ${r.site_code ?? r.site_name} · ${name} (${r.reservation_type}, ${r.status}) · ` +
      `${toDateOnlyStr(r.check_in_date)} → ${toDateOnlyStr(r.check_out_date)} (${r.nights}n) · ` +
      `calc ${money(r.calculated_total_cents ?? 0)} · override ${
        r.price_override_flag ? money(r.amount_override_cents ?? 0) : "none"
      } · net paid ${money(paid)} · invoice ${r.invoice_number ?? "—"}`
  );
  console.log("\nPeriods before:");
  for (const p of periodsBefore as Array<Record<string, unknown>>) {
    console.log(
      `  P${p.period_index} ${toDateOnlyStr(p.period_start as string)} → ${toDateOnlyStr(p.period_end as string)} ` +
        `(${p.nights}n) due ${money(Number(p.amount_due_cents))} paid ${money(Number(p.amount_paid_cents))} ` +
        `${p.status} due_date ${p.due_date ? toDateOnlyStr(p.due_date as string) : "—"}`
    );
  }

  console.log(
    `\nPlan: override total → ${money(OVERRIDE_CENTS)} (${OVERRIDE_REASON}). ` +
      `Expect Nov stub waived, Dec ${money(15000)} paid with existing ${money(paid)}, Jan–Mar ${money(15000)} each unpaid.`
  );

  if (!execute) {
    console.log("\nDry run — pass --execute to apply.");
    return;
  }

  await sql`
    UPDATE camp_reservations
    SET amount_override_cents = ${OVERRIDE_CENTS},
        override_reason = ${OVERRIDE_REASON},
        price_override_flag = TRUE,
        updated_at = NOW()
    WHERE id = ${r.id}
  `;

  const balance = await syncBillingPeriodsForReservation({
    reservationId: r.id,
    checkInDate: toDateOnlyStr(r.check_in_date),
    checkOutDate: toDateOnlyStr(r.check_out_date),
    isMember: r.reservation_type === "member",
    rates: siteRatesFromRow(r),
    billingMode: reservationBillingMode(r.billing_mode),
    effectiveTotalCents: OVERRIDE_CENTS,
  });

  const periodsAfter = await sql`
    SELECT period_index, period_start, period_end, nights, amount_due_cents, amount_paid_cents, status, due_date
    FROM camp_billing_periods WHERE reservation_id = ${r.id} ORDER BY period_index
  `;

  console.log(
    `\nApplied. Total due ${money(balance.totalDueCents)} · paid ${money(balance.totalPaidCents)} · balance ${money(
      balance.balanceDueCents
    )}`
  );
  console.log("Periods after:");
  for (const p of periodsAfter as Array<Record<string, unknown>>) {
    console.log(
      `  P${p.period_index} ${toDateOnlyStr(p.period_start as string)} → ${toDateOnlyStr(p.period_end as string)} ` +
        `(${p.nights}n) due ${money(Number(p.amount_due_cents))} paid ${money(Number(p.amount_paid_cents))} ` +
        `${p.status} due_date ${p.due_date ? toDateOnlyStr(p.due_date as string) : "—"}`
    );
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
