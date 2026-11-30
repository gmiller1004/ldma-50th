/**
 * Issue $100 Stanton camp credit for Gen's staff-taken Detector Academy deposits.
 *
 *   npx tsx --env-file=.env.local scripts/backfill-academy-deposit-credit.ts
 *   npx tsx --env-file=.env.local scripts/backfill-academy-deposit-credit.ts --execute
 */
import { lookupMember } from "@/lib/salesforce";
import {
  ACADEMY_DEPOSIT_CREDIT_CENTS,
  CAMP_CREDIT_SOURCES,
  STANTON_CAMP_SLUG,
  getCampCreditBalanceCents,
  issueCampCredit,
} from "@/lib/camp-credit";

const execute = process.argv.includes("--execute");
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Gen — Member Services (issued these deposits in Salesforce). */
const ISSUED_BY_CONTACT_ID = "0031N00001zgiW1QAI";

const MEMBERS: { name: string; memberNumber: string }[] = [
  { name: "Conrad Funke", memberNumber: "2950793" },
  { name: "Stephen Judd", memberNumber: "2875087" },
  { name: "Richard Lambert", memberNumber: "2904808" },
];

async function main() {
  for (const m of MEMBERS) {
    const found = await lookupMember(m.memberNumber);
    if (!found.valid || !found.contactId) {
      console.log(`MISS ${m.name} #${m.memberNumber} — not found in Salesforce`);
      continue;
    }
    const displayName =
      [found.firstName, found.lastName].filter(Boolean).join(" ").trim() || m.name;
    const before = await getCampCreditBalanceCents(found.contactId, STANTON_CAMP_SLUG);
    console.log(
      `${displayName} #${found.memberNumber ?? m.memberNumber} (${found.contactId}) · balance ${money(before)}`
    );

    if (!execute) {
      console.log(`  dry run — would issue ${money(ACADEMY_DEPOSIT_CREDIT_CENTS)} academy_deposit_staff`);
      continue;
    }

    const result = await issueCampCredit({
      campSlug: STANTON_CAMP_SLUG,
      memberContactId: found.contactId,
      memberNumber: found.memberNumber ?? m.memberNumber,
      memberDisplayName: displayName,
      amountCents: ACADEMY_DEPOSIT_CREDIT_CENTS,
      source: CAMP_CREDIT_SOURCES.academyDepositStaff,
      note: "Detector Academy $100 deposit — Gen / Salesforce (backfill)",
      createdByContactId: ISSUED_BY_CONTACT_ID,
    });

    if (!result.ok) {
      console.log(`  FAILED: ${result.error}`);
      continue;
    }
    console.log(`  issued → balance ${money(result.balanceCents)}`);
  }

  if (!execute) {
    console.log("\nDry run only. Pass --execute to issue credit.");
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
