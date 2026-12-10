import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STANTON_DETECTOR_TRAINING_SESSIONS } from "./stanton-detector-training.ts";
import { buildStantonDetectorTrainingRosterCsv } from "./stanton-detector-training-roster-export.ts";

const session = STANTON_DETECTOR_TRAINING_SESSIONS.find((s) => s.id === "2026-12-28")!;

describe("detector training roster CSV export", () => {
  it("includes session summary and participant columns for Kevin / caretaker", () => {
    const csv = buildStantonDetectorTrainingRosterCsv({
      session,
      registeredCount: 3,
      registeredPeople: 2,
      plusOneCount: 1,
      waitlistCount: 1,
      spotsRemaining: 22,
      generatedAt: new Date("2026-12-10T19:00:00.000Z"),
      registrations: [
        {
          id: "r1",
          sessionId: session.id,
          memberContactId: "c1",
          memberNumber: "2871588",
          memberName: "Tim Example",
          memberEmail: "tim@example.com",
          status: "registered",
          waitlistPosition: null,
          plusOne: true,
          campReservationId: "stay1",
          coveringStayStatus: "checked_in",
          coveringCheckIn: "2026-12-27",
          coveringCheckOut: "2026-12-30",
          coveringSiteName: "A-12 — Dry",
          coveringInvoiceNumber: "STA-2026-0100",
          coveringGuestPhone: "555-0100",
          createdAt: "2026-12-01T12:00:00.000Z",
        },
        {
          id: "r2",
          sessionId: session.id,
          memberContactId: "c2",
          memberNumber: "1111111",
          memberName: "Wait Person",
          memberEmail: "wait@example.com",
          status: "waitlist",
          waitlistPosition: 1,
          plusOne: false,
          campReservationId: null,
          coveringStayStatus: null,
          coveringCheckIn: null,
          coveringCheckOut: null,
          coveringSiteName: null,
          coveringInvoiceNumber: null,
          coveringGuestPhone: null,
          createdAt: "2026-12-02T12:00:00.000Z",
        },
      ],
    });

    assert.match(csv, /Stanton detector training — December 28–29, 2026/);
    assert.match(csv, /Kevin Hoagland/);
    assert.match(csv, /Seat #,Status,Waitlist Position,Member Name/);
    assert.match(csv, /1,Registered,,Tim Example,2871588,tim@example\.com,555-0100,Yes,2/);
    assert.match(csv, /A-12 · Dry,2026-12-27,2026-12-30,checked in,STA-2026-0100,Yes/);
    assert.match(csv, /,Waitlist,1,Wait Person,1111111,wait@example\.com,,No,0/);
    assert.match(csv, /Exported: 2026-12-10T19:00:00\.000Z/);
  });
});
