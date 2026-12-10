import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STANTON_DETECTOR_TRAINING_SESSIONS,
  reservationCoversTrainingSession,
  stayCoversTrainingNight,
  staysCoverTrainingSession,
} from "./stanton-detector-training.ts";

const decSession = STANTON_DETECTOR_TRAINING_SESSIONS.find((s) => s.id === "2026-12-28")!;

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
});
