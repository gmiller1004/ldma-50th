import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { maxEarlyCheckoutRefundCents, defaultEarlyCheckoutDate } from "./early-checkout-shared.ts";

describe("maxEarlyCheckoutRefundCents", () => {
  it("caps by unused stay value when paid more than unused nights", () => {
    assert.equal(
      maxEarlyCheckoutRefundCents({ unusedStayValueCents: 3600, netPaidCents: 12000 }),
      3600
    );
  });

  it("caps by net paid when unused nights exceed what was paid", () => {
    assert.equal(
      maxEarlyCheckoutRefundCents({ unusedStayValueCents: 9000, netPaidCents: 2400 }),
      2400
    );
  });

  it("returns 0 when either side is zero or negative", () => {
    assert.equal(maxEarlyCheckoutRefundCents({ unusedStayValueCents: 0, netPaidCents: 5000 }), 0);
    assert.equal(maxEarlyCheckoutRefundCents({ unusedStayValueCents: 5000, netPaidCents: 0 }), 0);
    assert.equal(maxEarlyCheckoutRefundCents({ unusedStayValueCents: -100, netPaidCents: 5000 }), 0);
  });
});

describe("defaultEarlyCheckoutDate", () => {
  it("returns null when stay cannot be shortened", () => {
    assert.equal(defaultEarlyCheckoutDate("stanton-arizona", "2026-11-30", "2026-12-01"), null);
  });

  it("clamps camp today into the early-checkout range", () => {
    const d = defaultEarlyCheckoutDate("stanton-arizona", "2026-11-01", "2026-12-15");
    assert.ok(d);
    assert.match(d!, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(d! > "2026-11-01");
    assert.ok(d! < "2026-12-15");
  });
});
