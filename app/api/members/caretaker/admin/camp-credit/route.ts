import { NextRequest, NextResponse } from "next/server";
import { getCaretakerAccess } from "@/lib/caretaker-auth";
import {
  ACADEMY_DEPOSIT_CREDIT_CENTS,
  CAMP_CREDIT_SOURCES,
  STANTON_CAMP_SLUG,
  getCampCreditBalanceCents,
  issueCampCredit,
  listCampCreditLedger,
} from "@/lib/camp-credit";
import { hasDb } from "@/lib/db";

/**
 * GET /api/members/caretaker/admin/camp-credit?contactId=…&campSlug=stanton-arizona
 * Director-only: balance + recent ledger for a member.
 */
export async function GET(request: NextRequest) {
  const access = await getCaretakerAccess();
  if (!access || access.mode !== "admin") {
    return NextResponse.json({ error: "Caretaker admin access required" }, { status: 403 });
  }
  if (!hasDb()) {
    return NextResponse.json({ error: "Database not available" }, { status: 503 });
  }

  const contactId = request.nextUrl.searchParams.get("contactId")?.trim() || "";
  const campSlug = request.nextUrl.searchParams.get("campSlug")?.trim() || STANTON_CAMP_SLUG;
  if (!contactId) {
    return NextResponse.json({ error: "contactId required" }, { status: 400 });
  }

  const [balanceCents, ledger] = await Promise.all([
    getCampCreditBalanceCents(contactId, campSlug),
    listCampCreditLedger(contactId, campSlug),
  ]);

  return NextResponse.json({
    campSlug,
    balanceCents,
    defaultAcademyDepositCents: ACADEMY_DEPOSIT_CREDIT_CENTS,
    ledger,
  });
}

/**
 * POST /api/members/caretaker/admin/camp-credit
 * Director-only: issue camp credit (default $100 academy deposit).
 */
export async function POST(request: NextRequest) {
  const access = await getCaretakerAccess();
  if (!access || access.mode !== "admin") {
    return NextResponse.json({ error: "Caretaker admin access required" }, { status: 403 });
  }
  if (!hasDb()) {
    return NextResponse.json({ error: "Database not available" }, { status: 503 });
  }

  let body: {
    contactId?: string;
    memberNumber?: string;
    memberDisplayName?: string;
    campSlug?: string;
    amountCents?: number;
    source?: string;
    note?: string;
    allowDuplicateAcademyDeposit?: boolean;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const contactId = typeof body.contactId === "string" ? body.contactId.trim() : "";
  if (!contactId) {
    return NextResponse.json({ error: "contactId required" }, { status: 400 });
  }

  const source =
    typeof body.source === "string" && body.source.trim()
      ? body.source.trim()
      : CAMP_CREDIT_SOURCES.academyDepositStaff;
  const amountCents =
    typeof body.amountCents === "number" && body.amountCents > 0
      ? Math.round(body.amountCents)
      : ACADEMY_DEPOSIT_CREDIT_CENTS;

  const result = await issueCampCredit({
    campSlug: typeof body.campSlug === "string" ? body.campSlug : STANTON_CAMP_SLUG,
    memberContactId: contactId,
    memberNumber: typeof body.memberNumber === "string" ? body.memberNumber.trim() : null,
    memberDisplayName:
      typeof body.memberDisplayName === "string" ? body.memberDisplayName.trim() : null,
    amountCents,
    source,
    note: typeof body.note === "string" ? body.note : null,
    createdByContactId: access.contactId,
    allowDuplicateAcademyDeposit: body.allowDuplicateAcademyDeposit === true,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const ledger = await listCampCreditLedger(
    contactId,
    typeof body.campSlug === "string" ? body.campSlug.trim() || STANTON_CAMP_SLUG : STANTON_CAMP_SLUG
  );

  return NextResponse.json({
    ok: true,
    entryId: result.entryId,
    balanceCents: result.balanceCents,
    ledger,
  });
}
