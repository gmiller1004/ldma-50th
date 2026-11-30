/**
 * Issue / claw back Stanton camp credit when a Detector Academy $100 deposit
 * is paid (or fully refunded) in Shopify.
 */
import {
  ACADEMY_DEPOSIT_CREDIT_CENTS,
  CAMP_CREDIT_SOURCES,
  STANTON_CAMP_SLUG,
  getCampCreditBalanceCents,
  issueCampCredit,
} from "@/lib/camp-credit";
import { DETECTOR_ACADEMY_DEPOSIT_VARIANT_ID } from "@/lib/detector-academy";
import { sql, hasDb } from "@/lib/db";
import { getSalesforceRestClient } from "@/lib/salesforce";
import type { ShopifyOrderPayload } from "@/lib/salesforce-event-sync";

/** created_by_contact_id for automated Shopify issues (not a Salesforce Id). */
export const CAMP_CREDIT_SHOPIFY_ISSUER = "shopify-webhook";

const SF_VERSION = process.env.SALESFORCE_API_VERSION || "v59.0";

export type AcademyDepositCreditResult = {
  action: "issued" | "clawed_back" | "skipped";
  reason?: string;
  orderId?: string;
  amountCents?: number;
  balanceCents?: number;
  error?: string;
};

function escapeSoql(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

function orderBuyerEmail(order: ShopifyOrderPayload): string | null {
  const e = order.email || order.contact_email || order.customer?.email || null;
  return typeof e === "string" && e.includes("@") ? e.trim().toLowerCase() : null;
}

function isFullyRefunded(order: ShopifyOrderPayload): boolean {
  return (order.financial_status || "").toLowerCase() === "refunded";
}

function isPaidEnough(order: ShopifyOrderPayload): boolean {
  const fs = (order.financial_status || "").toLowerCase();
  return fs === "paid" || fs === "partially_paid";
}

/** Count of Detector Academy deposit variant units on the order. */
export function academyDepositQuantity(order: ShopifyOrderPayload): number {
  let qty = 0;
  for (const line of order.line_items ?? []) {
    const variantId = line.variant_id != null ? String(line.variant_id) : "";
    if (variantId !== DETECTOR_ACADEMY_DEPOSIT_VARIANT_ID) continue;
    const q = typeof line.quantity === "number" && line.quantity > 0 ? Math.floor(line.quantity) : 1;
    qty += q;
  }
  return qty;
}

export function orderHasAcademyDeposit(order: ShopifyOrderPayload): boolean {
  return academyDepositQuantity(order) > 0;
}

async function resolveMemberForEmail(email: string): Promise<{
  contactId: string;
  memberNumber: string | null;
  displayName: string | null;
} | null> {
  const client = await getSalesforceRestClient();
  if (!client) return null;

  const q = `SELECT Id, Customer_Number__c, FirstName, LastName FROM Contact WHERE Email = '${escapeSoql(
    email
  )}' ORDER BY Customer_Number__c NULLS LAST, CreatedDate ASC LIMIT 5`;
  const url = `${client.instanceUrl}/services/data/${SF_VERSION}/query?q=${encodeURIComponent(q)}`;
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${client.accessToken}` },
    });
    if (!res.ok) {
      console.error("[camp-credit-shopify] Contact query failed:", await res.text());
      return null;
    }
    const data = (await res.json()) as {
      records?: Array<{
        Id: string;
        Customer_Number__c?: string | number | null;
        FirstName?: string | null;
        LastName?: string | null;
      }>;
    };
    const records = data.records ?? [];
    if (records.length === 0) return null;
    const preferred =
      records.find((r) => r.Customer_Number__c != null && String(r.Customer_Number__c).trim()) ??
      records[0];
    const memberNumber =
      preferred.Customer_Number__c != null ? String(preferred.Customer_Number__c).trim() : null;
    const displayName =
      [preferred.FirstName, preferred.LastName].filter(Boolean).join(" ").trim() || null;
    return { contactId: preferred.Id, memberNumber, displayName };
  } catch (e) {
    console.error("[camp-credit-shopify] Contact query error:", e);
    return null;
  }
}

async function findIssueByShopifyOrderId(orderId: string): Promise<{
  id: string;
  memberContactId: string;
  amountCents: number;
  campSlug: string;
} | null> {
  if (!hasDb() || !sql) return null;
  const rows = await sql`
    SELECT id, member_contact_id, amount_cents, camp_slug
    FROM camp_credit_ledger
    WHERE shopify_order_id = ${orderId} AND entry_type = 'issue'
    LIMIT 1
  `;
  const row = (Array.isArray(rows) ? rows[0] : undefined) as
    | {
        id: string;
        member_contact_id: string;
        amount_cents: number;
        camp_slug: string;
      }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    memberContactId: row.member_contact_id,
    amountCents: Number(row.amount_cents),
    campSlug: row.camp_slug,
  };
}

/**
 * Issue credit for a paid academy deposit order, or claw back on full refund.
 * Idempotent via shopify_order_id unique index.
 */
export async function syncAcademyDepositCampCredit(
  order: ShopifyOrderPayload
): Promise<AcademyDepositCreditResult> {
  const orderId = order.id != null ? String(order.id) : "";
  if (!orderId) return { action: "skipped", reason: "missing_order_id" };

  const qty = academyDepositQuantity(order);
  if (qty < 1) return { action: "skipped", reason: "no_academy_deposit", orderId };

  if (!hasDb() || !sql) {
    return { action: "skipped", reason: "database_unavailable", orderId };
  }

  if (isFullyRefunded(order) || !isPaidEnough(order)) {
    return clawbackAcademyDepositCredit(orderId, qty);
  }

  const existing = await findIssueByShopifyOrderId(orderId);
  if (existing) {
    const balanceCents = await getCampCreditBalanceCents(existing.memberContactId, existing.campSlug);
    return {
      action: "skipped",
      reason: "already_issued",
      orderId,
      amountCents: existing.amountCents,
      balanceCents,
    };
  }

  const email = orderBuyerEmail(order);
  if (!email) {
    return { action: "skipped", reason: "missing_email", orderId, error: "Order missing buyer email" };
  }

  const member = await resolveMemberForEmail(email);
  if (!member) {
    return {
      action: "skipped",
      reason: "member_not_found",
      orderId,
      error: `No Salesforce Contact for ${email}`,
    };
  }

  const amountCents = ACADEMY_DEPOSIT_CREDIT_CENTS * qty;
  const result = await issueCampCredit({
    campSlug: STANTON_CAMP_SLUG,
    memberContactId: member.contactId,
    memberNumber: member.memberNumber,
    memberDisplayName: member.displayName,
    amountCents,
    source: CAMP_CREDIT_SOURCES.academyDepositShopify,
    note: `Detector Academy deposit — Shopify order ${orderId}`,
    shopifyOrderId: orderId,
    createdByContactId: CAMP_CREDIT_SHOPIFY_ISSUER,
  });

  if (!result.ok) {
    return { action: "skipped", reason: "issue_failed", orderId, error: result.error };
  }

  return {
    action: "issued",
    orderId,
    amountCents,
    balanceCents: result.balanceCents,
  };
}

async function clawbackAcademyDepositCredit(
  orderId: string,
  qty: number
): Promise<AcademyDepositCreditResult> {
  const existing = await findIssueByShopifyOrderId(orderId);
  if (!existing) {
    return { action: "skipped", reason: "no_credit_to_claw_back", orderId };
  }

  const balance = await getCampCreditBalanceCents(existing.memberContactId, existing.campSlug);
  const maxClawback = Math.min(existing.amountCents, ACADEMY_DEPOSIT_CREDIT_CENTS * qty, balance);
  if (maxClawback < 1) {
    return {
      action: "skipped",
      reason: "credit_already_spent",
      orderId,
      amountCents: 0,
      balanceCents: balance,
    };
  }

  if (!sql) {
    return { action: "skipped", reason: "database_unavailable", orderId };
  }

  try {
    await sql`
      INSERT INTO camp_credit_ledger (
        camp_slug, member_contact_id, member_number, member_display_name,
        entry_type, amount_cents, source, note, created_by_contact_id
      )
      SELECT
        camp_slug, member_contact_id, member_number, member_display_name,
        'adjust', ${-maxClawback}, ${CAMP_CREDIT_SOURCES.adjust},
        ${`Claw back — Shopify order ${orderId} refunded`},
        ${CAMP_CREDIT_SHOPIFY_ISSUER}
      FROM camp_credit_ledger
      WHERE id = ${existing.id}
    `;
  } catch (e) {
    console.error("[camp-credit-shopify] clawback failed:", e);
    return { action: "skipped", reason: "clawback_failed", orderId, error: "Could not claw back credit" };
  }

  const balanceCents = await getCampCreditBalanceCents(existing.memberContactId, existing.campSlug);
  return {
    action: "clawed_back",
    orderId,
    amountCents: maxClawback,
    balanceCents,
  };
}
