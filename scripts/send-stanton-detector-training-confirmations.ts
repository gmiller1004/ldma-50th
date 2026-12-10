/**
 * Backfill SendGrid status emails for everyone currently on a detector training roster.
 *
 *   node --env-file=.env.local --import tsx scripts/send-stanton-detector-training-confirmations.ts
 *   node --env-file=.env.local --import tsx scripts/send-stanton-detector-training-confirmations.ts --execute
 *   node --env-file=.env.local --import tsx scripts/send-stanton-detector-training-confirmations.ts --execute --session=2026-12-28
 */
import { neon } from "@neondatabase/serverless";
import {
  STANTON_DETECTOR_TRAINING_PATH,
  getStantonDetectorTrainingSession,
} from "../lib/stanton-detector-training";
import { sendStantonDetectorTrainingStatusEmail } from "../lib/sendgrid";

const execute = process.argv.includes("--execute");
const sessionArg = process.argv.find((a) => a.startsWith("--session="));
const SESSION_ID = sessionArg?.split("=")[1]?.trim() || "2026-12-28";

const sql = neon(
  process.env.STORAGE_DATABASE_URL || process.env.POSTGRES_URL || process.env.DATABASE_URL || ""
);

function manageUrl(): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://myldma.com").replace(/\/$/, "");
  return `${base}${STANTON_DETECTOR_TRAINING_PATH}`;
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const session = getStantonDetectorTrainingSession(SESSION_ID);
  if (!session) throw new Error(`Unknown session ${SESSION_ID}`);

  const rows = (await sql`
    SELECT
      r.id,
      r.status,
      r.member_email,
      r.member_name,
      r.member_number,
      CASE WHEN r.status = 'waitlist' THEN (
        SELECT COUNT(*)::int
        FROM stanton_detector_training_registrations w
        WHERE w.session_id = r.session_id
          AND w.status = 'waitlist'
          AND w.created_at <= r.created_at
      ) END AS waitlist_position
    FROM stanton_detector_training_registrations r
    WHERE r.session_id = ${SESSION_ID}
      AND r.status IN ('registered', 'waitlist')
    ORDER BY
      CASE WHEN r.status = 'registered' THEN 0 ELSE 1 END,
      r.created_at ASC
  `) as {
    id: string;
    status: "registered" | "waitlist";
    member_email: string | null;
    member_name: string | null;
    member_number: string | null;
    waitlist_position: number | null;
  }[];

  console.log(
    `${execute ? "SENDING" : "DRY RUN"} ${rows.length} status emails for ${session.label} (${SESSION_ID})`
  );

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    const email = row.member_email?.trim() || "";
    const name = row.member_name?.trim() || `Member #${row.member_number ?? "?"}`;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      console.log(`SKIP (no email): ${name} (#${row.member_number ?? "—"}) ${row.status}`);
      skipped += 1;
      continue;
    }

    const kind = row.status === "waitlist" ? "waitlist" : "confirmed";
    console.log(
      `${execute ? "SEND" : "WOULD SEND"} ${kind} → ${email} (${name}${
        kind === "waitlist" && row.waitlist_position ? ` · waitlist #${row.waitlist_position}` : ""
      })`
    );

    if (!execute) continue;

    const ok = await sendStantonDetectorTrainingStatusEmail({
      to: email,
      memberName: name,
      kind,
      sessionLabel: session.label,
      trainerName: session.trainerName,
      locationLabel: session.locationLabel,
      manageUrl: manageUrl(),
      waitlistPosition: row.waitlist_position,
    });
    if (ok) sent += 1;
    else failed += 1;
    await sleep(200);
  }

  console.log({ sent, skipped, failed, dryRun: !execute });
  if (!execute) console.log("Re-run with --execute to send.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
