/**
 * Stanton (and future camp) member credit wallet.
 * Detector Academy $100 deposits become spendable site-fee credit; leftover carries forward.
 */
import { sql, hasDb } from "@/lib/db";
import { applyPaymentsToExistingPeriods, getReservationBalance } from "@/lib/reservation-billing";
import {
  ACADEMY_DEPOSIT_CREDIT_CENTS,
  CAMP_CREDIT_SOURCES,
  STANTON_CAMP_SLUG,
  academyDepositSources,
  type CampCreditSource,
} from "@/lib/camp-credit-shared";

export {
  ACADEMY_DEPOSIT_CREDIT_CENTS,
  CAMP_CREDIT_SOURCES,
  STANTON_CAMP_SLUG,
  academyDepositSources,
  type CampCreditSource,
} from "@/lib/camp-credit-shared";

export type CampCreditLedgerEntry = {
  id: string;
  campSlug: string;
  memberContactId: string;
  memberNumber: string | null;
  memberDisplayName: string | null;
  entryType: "issue" | "apply" | "adjust";
  amountCents: number;
  source: string;
  note: string | null;
  reservationId: string | null;
  paymentId: string | null;
  shopifyOrderId: string | null;
  createdByContactId: string;
  createdAt: string;
};

export async function getCampCreditBalanceCents(
  memberContactId: string,
  campSlug: string = STANTON_CAMP_SLUG
): Promise<number> {
  if (!hasDb() || !sql || !memberContactId) return 0;
  const rows = await sql`
    SELECT COALESCE(SUM(amount_cents), 0)::int AS balance_cents
    FROM camp_credit_ledger
    WHERE member_contact_id = ${memberContactId} AND camp_slug = ${campSlug}
  `;
  const row = (Array.isArray(rows) ? rows[0] : undefined) as { balance_cents: number } | undefined;
  return Math.max(0, row?.balance_cents ?? 0);
}

export async function listCampCreditLedger(
  memberContactId: string,
  campSlug: string = STANTON_CAMP_SLUG,
  limit = 50
): Promise<CampCreditLedgerEntry[]> {
  if (!hasDb() || !sql || !memberContactId) return [];
  const rows = await sql`
    SELECT id, camp_slug, member_contact_id, member_number, member_display_name,
           entry_type, amount_cents, source, note, reservation_id, payment_id,
           shopify_order_id, created_by_contact_id, created_at
    FROM camp_credit_ledger
    WHERE member_contact_id = ${memberContactId} AND camp_slug = ${campSlug}
    ORDER BY created_at DESC
    LIMIT ${limit}
  `;
  const list = (Array.isArray(rows) ? rows : []) as Record<string, unknown>[];
  return list.map(mapLedgerRow);
}

async function hasAcademyDepositIssue(
  memberContactId: string,
  campSlug: string
): Promise<boolean> {
  if (!hasDb() || !sql) return false;
  const sources = academyDepositSources();
  const rows = await sql`
    SELECT id FROM camp_credit_ledger
    WHERE member_contact_id = ${memberContactId}
      AND camp_slug = ${campSlug}
      AND entry_type = 'issue'
      AND source = ANY(${sources}::text[])
    LIMIT 1
  `;
  return Array.isArray(rows) && rows.length > 0;
}

export async function issueCampCredit(input: {
  campSlug?: string;
  memberContactId: string;
  memberNumber?: string | null;
  memberDisplayName?: string | null;
  amountCents: number;
  source: CampCreditSource | string;
  note?: string | null;
  shopifyOrderId?: string | null;
  createdByContactId: string;
  /** Allow a second academy deposit issue for the same member (rare). */
  allowDuplicateAcademyDeposit?: boolean;
}): Promise<{ ok: true; entryId: string; balanceCents: number } | { ok: false; error: string }> {
  if (!hasDb() || !sql) return { ok: false, error: "Database not available" };

  const campSlug = (input.campSlug || STANTON_CAMP_SLUG).trim();
  const memberContactId = input.memberContactId.trim();
  const amountCents = Math.round(input.amountCents);
  const source = String(input.source || "").trim();
  const createdByContactId = input.createdByContactId.trim();

  if (!campSlug || !memberContactId || !createdByContactId) {
    return { ok: false, error: "camp, member, and issuer are required" };
  }
  if (amountCents < 1) return { ok: false, error: "amountCents must be positive" };
  if (!source) return { ok: false, error: "source is required" };

  const isAcademy = academyDepositSources().includes(source);
  if (isAcademy && !input.allowDuplicateAcademyDeposit) {
    if (await hasAcademyDepositIssue(memberContactId, campSlug)) {
      return {
        ok: false,
        error: "This member already has an academy deposit credit for this camp",
      };
    }
  }

  try {
    const inserted = await sql`
      INSERT INTO camp_credit_ledger (
        camp_slug, member_contact_id, member_number, member_display_name,
        entry_type, amount_cents, source, note, shopify_order_id, created_by_contact_id
      )
      VALUES (
        ${campSlug}, ${memberContactId}, ${input.memberNumber ?? null},
        ${input.memberDisplayName ?? null}, 'issue', ${amountCents}, ${source},
        ${input.note?.trim() || null}, ${input.shopifyOrderId ?? null}, ${createdByContactId}
      )
      RETURNING id
    `;
    const row = (Array.isArray(inserted) ? inserted[0] : undefined) as { id: string } | undefined;
    if (!row?.id) return { ok: false, error: "Could not issue credit" };
    const balanceCents = await getCampCreditBalanceCents(memberContactId, campSlug);
    return { ok: true, entryId: row.id, balanceCents };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/idx_camp_credit_shopify_order|duplicate key/i.test(msg)) {
      return { ok: false, error: "Credit already issued for this Shopify order" };
    }
    console.error("[camp-credit] issue failed:", e);
    return { ok: false, error: "Could not issue credit" };
  }
}

/**
 * Apply available camp credit to a reservation as a camp_payments row (method=credit)
 * and debit the ledger. Caps at min(available credit, balance due, optional amount).
 */
export async function applyCampCreditToReservation(input: {
  reservationId: string;
  campSlug: string;
  amountCents?: number;
  createdByContactId: string;
  recipientEmail?: string;
  recipientDisplayName?: string;
}): Promise<
  | {
      ok: true;
      appliedCents: number;
      creditBalanceCents: number;
      balanceDueCents: number;
      totalPaidCents: number;
      totalDueCents: number;
      paymentId: string;
    }
  | { ok: false; error: string }
> {
  if (!hasDb() || !sql) return { ok: false, error: "Database not available" };

  const reservationId = input.reservationId.trim();
  const campSlug = input.campSlug.trim();
  const createdByContactId = input.createdByContactId.trim();
  if (!reservationId || !campSlug || !createdByContactId) {
    return { ok: false, error: "reservation, camp, and staff id are required" };
  }

  const resRows = await sql`
    SELECT id, camp_slug, status, member_contact_id, member_number, member_display_name,
           invoice_number, guest_first_name, guest_last_name, reservation_type
    FROM camp_reservations
    WHERE id = ${reservationId} AND camp_slug = ${campSlug}
    LIMIT 1
  `;
  const res = (Array.isArray(resRows) ? resRows[0] : undefined) as
    | {
        id: string;
        camp_slug: string;
        status: string;
        member_contact_id: string | null;
        member_number: string | null;
        member_display_name: string | null;
        invoice_number: string | null;
        guest_first_name: string | null;
        guest_last_name: string | null;
        reservation_type: string;
      }
    | undefined;

  if (!res) return { ok: false, error: "Reservation not found" };
  if (res.status === "cancelled") return { ok: false, error: "Cannot apply credit to a cancelled reservation" };
  if (!res.member_contact_id) {
    return { ok: false, error: "Camp credit can only be applied to member reservations" };
  }

  const available = await getCampCreditBalanceCents(res.member_contact_id, campSlug);
  if (available < 1) return { ok: false, error: "No camp credit available for this member" };

  const balanceBefore = await getReservationBalance(reservationId);
  if (balanceBefore.balanceDueCents < 1) {
    return { ok: false, error: "Reservation has no balance due" };
  }

  const requested =
    typeof input.amountCents === "number" && input.amountCents > 0
      ? Math.round(input.amountCents)
      : Math.min(available, balanceBefore.balanceDueCents);
  const applyCents = Math.min(requested, available, balanceBefore.balanceDueCents);
  if (applyCents < 1) return { ok: false, error: "Nothing to apply" };

  const recipientEmail = (input.recipientEmail ?? "").trim();
  const recipientDisplayName =
    (input.recipientDisplayName ?? "").trim() ||
    res.member_display_name?.trim() ||
    [res.guest_first_name, res.guest_last_name].filter(Boolean).join(" ").trim() ||
    "Member";

  let paymentId: string;
  try {
    const inserted = await sql`
      INSERT INTO camp_payments (
        camp_slug, payment_type, method, amount_cents, reservation_id,
        member_contact_id, member_number, member_email, recipient_display_name,
        invoice_number, created_by_contact_id, created_at
      )
      VALUES (
        ${campSlug}, 'reservation', 'credit', ${applyCents}, ${reservationId},
        ${res.member_contact_id}, ${res.member_number}, ${recipientEmail}, ${recipientDisplayName},
        ${res.invoice_number}, ${createdByContactId}, NOW()
      )
      RETURNING id
    `;
    const payRow = (Array.isArray(inserted) ? inserted[0] : undefined) as { id: string } | undefined;
    if (!payRow?.id) return { ok: false, error: "Could not record credit payment" };
    paymentId = payRow.id;

    try {
      await applyPaymentsToExistingPeriods(reservationId);
    } catch (syncErr) {
      console.error("[camp-credit] apply sync failed, rolling back payment:", syncErr);
      await sql`DELETE FROM camp_payments WHERE id = ${paymentId}`;
      return { ok: false, error: "Credit could not be applied to billing. Please try again." };
    }

    await sql`
      INSERT INTO camp_credit_ledger (
        camp_slug, member_contact_id, member_number, member_display_name,
        entry_type, amount_cents, source, note, reservation_id, payment_id, created_by_contact_id
      )
      VALUES (
        ${campSlug}, ${res.member_contact_id}, ${res.member_number}, ${res.member_display_name},
        'apply', ${-applyCents}, ${CAMP_CREDIT_SOURCES.reservationApply},
        ${`Applied to reservation ${res.invoice_number ?? reservationId}`},
        ${reservationId}, ${paymentId}, ${createdByContactId}
      )
    `;
  } catch (e) {
    console.error("[camp-credit] apply failed:", e);
    return { ok: false, error: "Could not apply camp credit" };
  }

  const [creditBalanceCents, balance] = await Promise.all([
    getCampCreditBalanceCents(res.member_contact_id, campSlug),
    getReservationBalance(reservationId),
  ]);

  return {
    ok: true,
    appliedCents: applyCents,
    creditBalanceCents,
    balanceDueCents: balance.balanceDueCents,
    totalPaidCents: balance.totalPaidCents,
    totalDueCents: balance.totalDueCents,
    paymentId,
  };
}

function mapLedgerRow(row: Record<string, unknown>): CampCreditLedgerEntry {
  return {
    id: String(row.id),
    campSlug: String(row.camp_slug),
    memberContactId: String(row.member_contact_id),
    memberNumber: row.member_number != null ? String(row.member_number) : null,
    memberDisplayName: row.member_display_name != null ? String(row.member_display_name) : null,
    entryType: row.entry_type as CampCreditLedgerEntry["entryType"],
    amountCents: Number(row.amount_cents),
    source: String(row.source),
    note: row.note != null ? String(row.note) : null,
    reservationId: row.reservation_id != null ? String(row.reservation_id) : null,
    paymentId: row.payment_id != null ? String(row.payment_id) : null,
    shopifyOrderId: row.shopify_order_id != null ? String(row.shopify_order_id) : null,
    createdByContactId: String(row.created_by_contact_id),
    createdAt: String(row.created_at),
  };
}
