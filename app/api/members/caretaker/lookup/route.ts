import { NextRequest, NextResponse } from "next/server";
import { getCaretakerAccess } from "@/lib/caretaker-auth";
import {
  lookupMemberByContactId,
  searchMembersForCaretaker,
  type MemberLookupResult,
} from "@/lib/salesforce";
import { caretakerLookupFieldsFromBody } from "@/lib/member-contact-search";
import { caretakerMaintenanceDue } from "@/lib/member-access";
import { getCampCreditBalanceCents } from "@/lib/camp-credit";
import { campUsesReservations } from "@/lib/reservation-camps";

async function memberToCaretakerJson(
  member: MemberLookupResult,
  memberNumber: string | null,
  campSlug?: string | null
) {
  const displayName =
    [member.firstName, member.lastName].filter(Boolean).join(" ").trim() || "LDMA Member";

  const base = {
    contactId: member.contactId,
    memberNumber: memberNumber ?? "",
    displayName,
    email: member.email?.trim() || null,
    phone: member.phone?.trim() || null,
    isLdmaMember: member.hasMemberAccess === true || member.active === true,
    maintenanceFeesDue: caretakerMaintenanceDue(member),
    membershipDuesOwed: member.membershipDuesOwed ?? null,
    membershipBalance: member.membershipBalance ?? null,
  };

  const slug = typeof campSlug === "string" ? campSlug.trim() : "";
  if (!slug || !campUsesReservations(slug) || !member.contactId) {
    return base;
  }

  const campCreditAvailableCents = await getCampCreditBalanceCents(member.contactId, slug);
  return { ...base, campCreditAvailableCents };
}

/**
 * POST /api/members/caretaker/lookup
 * Body: { memberNumber } | { email } | { phone } | { name } | { contactId } (one at a time);
 * optional campSlug — when set, includes campCreditAvailableCents for that camp.
 * Returns member info, or { multiple: true, matches } when name/email/phone matches several contacts.
 */
export async function POST(request: NextRequest) {
  const access = await getCaretakerAccess();
  if (!access) {
    return NextResponse.json({ error: "Caretaker access required" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const campSlug = typeof body.campSlug === "string" ? body.campSlug.trim() : null;

  const fields = caretakerLookupFieldsFromBody(body);
  if ("contactId" in fields && fields.contactId) {
    const result = await lookupMemberByContactId(fields.contactId);
    if (result.status === "not_found") {
      return NextResponse.json({ error: result.error }, { status: 404 });
    }
    if (result.status === "multiple") {
      return NextResponse.json({
        multiple: true,
        matches: result.matches,
        warning: "Multiple members matched. Select the correct contact.",
      });
    }
    return NextResponse.json(
      await memberToCaretakerJson(result.member, result.memberNumber, campSlug)
    );
  }

  const { memberNumber, email, phone, name } = fields;
  if (!memberNumber && !email && !phone && !name) {
    return NextResponse.json(
      { error: "Provide name, memberNumber, email, or phone (one at a time)" },
      { status: 400 }
    );
  }

  const result = await searchMembersForCaretaker({ memberNumber, email, phone, name });
  if (result.status === "not_found") {
    return NextResponse.json({ error: result.error }, { status: 404 });
  }
  if (result.status === "multiple") {
    return NextResponse.json({
      multiple: true,
      matches: result.matches,
      warning: "Multiple members matched. Select the correct contact.",
    });
  }

  return NextResponse.json(
    await memberToCaretakerJson(result.member, result.memberNumber, campSlug)
  );
}
