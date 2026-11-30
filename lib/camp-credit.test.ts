import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ACADEMY_DEPOSIT_CREDIT_CENTS,
  CAMP_CREDIT_SOURCES,
  academyDepositSources,
} from "./camp-credit-shared.ts";

describe("camp credit constants", () => {
  it("academy deposit is $100", () => {
    assert.equal(ACADEMY_DEPOSIT_CREDIT_CENTS, 10000);
  });

  it("lists both academy issue sources for duplicate checks", () => {
    assert.deepEqual(academyDepositSources(), [
      CAMP_CREDIT_SOURCES.academyDepositStaff,
      CAMP_CREDIT_SOURCES.academyDepositShopify,
    ]);
  });
});
