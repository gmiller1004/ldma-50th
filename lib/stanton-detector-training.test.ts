import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STANTON_DETECTOR_TRAINING_SESSIONS,
  announcedStantonDetectorTrainingSessions,
  defaultStantonDetectorTrainingSessionId,
  reservationCoversTrainingSession,
  stayCoversTrainingNight,
  staysCoverTrainingSession,
  upcomingStantonDetectorTrainingSessions,
} from "./stanton-detector-training.ts";

const decSession = STANTON_DETECTOR_TRAINING_SESSIONS.find((s) => s.id === "2026-12-28")!;
const jan11Session = STANTON_DETECTOR_TRAINING_SESSIONS.find((s) => s.id === "2027-01-11")!;
const jan16Session = STANTON_DETECTOR_TRAINING_SESSIONS.find((s) => s.id === "2027-01-16")!;

/** Noon Arizona time on the given day (UTC-7, no DST). */
const azNoon = (isoDate: string) => new Date(`${isoDate}T19:00:00Z`);

describe("detector training session catalog", () => {
  it("Dec 28–29 and both January sessions are announced", () => {
    assert.deepEqual(
      announcedStantonDetectorTrainingSessions().map((s) => s.id),
      ["2026-12-28", "2027-01-11", "2027-01-16"]
    );
  });

  it("January sessions require checkout the morning after the second night", () => {
    assert.deepEqual(jan11Session.nights, ["2027-01-11", "2027-01-12"]);
    assert.equal(jan11Session.checkOutOnOrAfter, "2027-01-13");
    assert.deepEqual(jan16Session.nights, ["2027-01-16", "2027-01-17"]);
    assert.equal(jan16Session.checkOutOnOrAfter, "2027-01-18");
  });

  it("upcoming list drops a session once its last training day has passed", () => {
    assert.deepEqual(
      upcomingStantonDetectorTrainingSessions(azNoon("2026-12-10")).map((s) => s.id),
      ["2026-12-28", "2027-01-11", "2027-01-16"]
    );
    assert.deepEqual(
      upcomingStantonDetectorTrainingSessions(azNoon("2026-12-29")).map((s) => s.id),
      ["2026-12-28", "2027-01-11", "2027-01-16"]
    );
    assert.deepEqual(
      upcomingStantonDetectorTrainingSessions(azNoon("2026-12-30")).map((s) => s.id),
      ["2027-01-11", "2027-01-16"]
    );
    assert.deepEqual(
      upcomingStantonDetectorTrainingSessions(azNoon("2027-01-18")).map((s) => s.id),
      []
    );
  });
});

describe("detector training default session pick", () => {
  const sessions = [decSession, jan11Session, jan16Session];
  const open = { registeredCount: 0, waitlistCount: 0, spotsRemaining: 25 };
  const full = { registeredCount: 25, waitlistCount: 3, spotsRemaining: 0 };

  it("skips a full session for the first one with seats", () => {
    assert.equal(
      defaultStantonDetectorTrainingSessionId(sessions, {
        "2026-12-28": full,
        "2027-01-11": open,
        "2027-01-16": open,
      }),
      "2027-01-11"
    );
    assert.equal(
      defaultStantonDetectorTrainingSessionId(sessions, {
        "2026-12-28": full,
        "2027-01-11": full,
        "2027-01-16": open,
      }),
      "2027-01-16"
    );
  });

  it("keeps the earliest session when it has seats", () => {
    assert.equal(
      defaultStantonDetectorTrainingSessionId(sessions, { "2026-12-28": open, "2027-01-11": open }),
      "2026-12-28"
    );
  });

  it("falls back to the first session when every session is full", () => {
    assert.equal(
      defaultStantonDetectorTrainingSessionId(sessions, {
        "2026-12-28": full,
        "2027-01-11": full,
        "2027-01-16": full,
      }),
      "2026-12-28"
    );
  });

  it("treats unknown availability as open and handles no sessions", () => {
    assert.equal(defaultStantonDetectorTrainingSessionId(sessions, { "2026-12-28": full }), "2027-01-11");
    assert.equal(defaultStantonDetectorTrainingSessionId([], {}), undefined);
  });
});

describe("detector training stay coverage", () => {
  it("single stay covering both nights qualifies", () => {
    assert.equal(
      reservationCoversTrainingSession("2026-12-27", "2026-12-30", decSession),
      true
    );
  });

  it("single stay that leaves morning of Dec 29 does not cover both nights", () => {
    assert.equal(
      reservationCoversTrainingSession("2026-12-27", "2026-12-29", decSession),
      false
    );
  });

  it("Rebecca-style back-to-back stays cover Dec 28–29 together", () => {
    const stays = [
      { checkInDate: "2026-12-27", checkOutDate: "2026-12-29" },
      { checkInDate: "2026-12-29", checkOutDate: "2026-12-30" },
    ];
    assert.equal(staysCoverTrainingSession(stays, decSession), true);
    assert.equal(stayCoversTrainingNight("2026-12-27", "2026-12-29", "2026-12-28"), true);
    assert.equal(stayCoversTrainingNight("2026-12-27", "2026-12-29", "2026-12-29"), false);
    assert.equal(stayCoversTrainingNight("2026-12-29", "2026-12-30", "2026-12-29"), true);
  });

  it("gap between stays does not cover", () => {
    const stays = [
      { checkInDate: "2026-12-27", checkOutDate: "2026-12-28" },
      { checkInDate: "2026-12-29", checkOutDate: "2026-12-30" },
    ];
    assert.equal(staysCoverTrainingSession(stays, decSession), false);
  });

  it("January sessions use the same covering-stay rule", () => {
    assert.equal(reservationCoversTrainingSession("2027-01-11", "2027-01-13", jan11Session), true);
    assert.equal(reservationCoversTrainingSession("2027-01-11", "2027-01-12", jan11Session), false);
    assert.equal(
      staysCoverTrainingSession(
        [
          { checkInDate: "2027-01-15", checkOutDate: "2027-01-17" },
          { checkInDate: "2027-01-17", checkOutDate: "2027-01-18" },
        ],
        jan16Session
      ),
      true
    );
    assert.equal(reservationCoversTrainingSession("2026-12-27", "2026-12-30", jan11Session), false);
  });
});
