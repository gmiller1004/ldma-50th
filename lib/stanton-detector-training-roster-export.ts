/**
 * CSV export for Stanton detector training roster (director / caretaker / Kevin).
 * Client-safe: no DB or Next imports.
 */

import { escapeCsvField } from "@/lib/caretaker-payments-export";
import type { StantonDetectorTrainingSession } from "@/lib/stanton-detector-training";

export type RosterExportRow = {
  memberNumber: string | null;
  memberName: string | null;
  memberEmail: string | null;
  status: "registered" | "waitlist";
  waitlistPosition: number | null;
  plusOne: boolean;
  campReservationId: string | null;
  coveringStayStatus: string | null;
  coveringCheckIn: string | null;
  coveringCheckOut: string | null;
  coveringSiteName: string | null;
  coveringInvoiceNumber: string | null;
  coveringGuestPhone: string | null;
  createdAt: string;
};

const ROSTER_EXPORT_HEADERS = [
  "Seat #",
  "Status",
  "Waitlist Position",
  "Member Name",
  "Member Number",
  "Email",
  "Phone (stay)",
  "Plus One",
  "Seats Used",
  "Site",
  "Stay Check-In",
  "Stay Check-Out",
  "Stay Status",
  "Invoice #",
  "Covering Stay",
  "Signed Up At (UTC)",
] as const;

function formatStayStatus(status: string | null): string {
  if (!status) return "";
  return status.replace(/_/g, " ");
}

function formatSignedUpAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
}

/** CSV for directors / caretaker / Kevin — roster + covering stay details. */
export function buildStantonDetectorTrainingRosterCsv(input: {
  session: StantonDetectorTrainingSession;
  registrations: RosterExportRow[];
  registeredCount: number;
  registeredPeople: number;
  plusOneCount: number;
  waitlistCount: number;
  spotsRemaining: number;
  generatedAt?: Date;
}): string {
  const generatedAt = input.generatedAt ?? new Date();
  const lines: string[] = [
    escapeCsvField(`Stanton detector training — ${input.session.label}`),
    escapeCsvField(`Trainer: ${input.session.trainerName}`),
    escapeCsvField(`Location: ${input.session.locationLabel}`),
    escapeCsvField(
      `Nights: ${input.session.nights.join(" / ")} · Capacity: ${input.session.capacity}`
    ),
    escapeCsvField(
      `Seats used: ${input.registeredCount}/${input.session.capacity} (${input.registeredPeople} people · ${input.plusOneCount} plus-one${input.plusOneCount === 1 ? "" : "s"}) · Waitlist: ${input.waitlistCount} · Open: ${input.spotsRemaining}`
    ),
    escapeCsvField(`Exported: ${generatedAt.toISOString()}`),
    "",
    ROSTER_EXPORT_HEADERS.join(","),
  ];

  let registeredSeat = 0;
  for (const row of input.registrations) {
    if (row.status === "registered") registeredSeat += 1;
    const seatsUsed = row.status === "registered" ? (row.plusOne ? 2 : 1) : 0;
    const cells = [
      row.status === "registered" ? String(registeredSeat) : "",
      row.status === "registered" ? "Registered" : "Waitlist",
      row.waitlistPosition != null ? String(row.waitlistPosition) : "",
      row.memberName?.trim() || "",
      row.memberNumber?.trim() || "",
      row.memberEmail?.trim() || "",
      row.coveringGuestPhone?.trim() || "",
      row.plusOne ? "Yes" : "No",
      String(seatsUsed),
      row.coveringSiteName?.replace(/\s*—\s*/, " · ") || "",
      row.coveringCheckIn || "",
      row.coveringCheckOut || "",
      formatStayStatus(row.coveringStayStatus),
      row.coveringInvoiceNumber?.trim() || "",
      row.campReservationId ? "Yes" : "No",
      formatSignedUpAt(row.createdAt),
    ];
    lines.push(cells.map(escapeCsvField).join(","));
  }

  return `${lines.join("\n")}\n`;
}
