import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { academyDepositQuantity, orderHasAcademyDeposit } from "./camp-credit-shopify.ts";
import { DETECTOR_ACADEMY_DEPOSIT_VARIANT_ID } from "./detector-academy.ts";
import type { ShopifyOrderPayload } from "./salesforce-event-sync.ts";

describe("academyDepositQuantity", () => {
  it("returns 0 when no deposit line", () => {
    const order: ShopifyOrderPayload = {
      id: 1,
      line_items: [{ variant_id: "999", quantity: 1 }],
    };
    assert.equal(academyDepositQuantity(order), 0);
    assert.equal(orderHasAcademyDeposit(order), false);
  });

  it("counts deposit variant quantity", () => {
    const order: ShopifyOrderPayload = {
      id: 2,
      line_items: [
        { variant_id: DETECTOR_ACADEMY_DEPOSIT_VARIANT_ID, quantity: 2 },
        { variant_id: "111", quantity: 1 },
      ],
    };
    assert.equal(academyDepositQuantity(order), 2);
    assert.equal(orderHasAcademyDeposit(order), true);
  });
});
