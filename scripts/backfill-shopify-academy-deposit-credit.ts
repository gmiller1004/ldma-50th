/**
 * Find paid Shopify Detector Academy deposit orders and issue Stanton camp credit.
 *
 *   npx tsx --env-file=.env.local scripts/backfill-shopify-academy-deposit-credit.ts
 *   npx tsx --env-file=.env.local scripts/backfill-shopify-academy-deposit-credit.ts --execute
 */
import { shopifyAdminGraphql } from "@/lib/shopify-admin-auth";
import { DETECTOR_ACADEMY_DEPOSIT_VARIANT_ID, DETECTOR_ACADEMY_PRODUCT_GID } from "@/lib/detector-academy";
import {
  orderHasAcademyDeposit,
  syncAcademyDepositCampCredit,
} from "@/lib/camp-credit-shopify";
import type { ShopifyOrderPayload } from "@/lib/salesforce-event-sync";
import { shopifyAdminRestJson } from "@/lib/shopify-admin-auth";

const execute = process.argv.includes("--execute");

type OrdersPage = {
  orders: {
    nodes: { id: string; name: string; displayFinancialStatus: string | null }[];
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
  };
};

const ORDERS_QUERY = `query AcademyDepositOrders($q: String!, $after: String) {
  orders(first: 50, query: $q, after: $after, sortKey: CREATED_AT, reverse: true) {
    nodes { id name displayFinancialStatus }
    pageInfo { hasNextPage endCursor }
  }
}`;

function numericId(gid: string): string {
  return gid.split("/").pop() ?? gid;
}

async function main() {
  // Broad product search, then filter to deposit variant via REST (full line items).
  const productNumeric = numericId(DETECTOR_ACADEMY_PRODUCT_GID);
  const q = `product_id:${productNumeric} financial_status:paid`;
  console.log(`Searching Shopify: ${q} (deposit variant ${DETECTOR_ACADEMY_DEPOSIT_VARIANT_ID})`);

  let after: string | null = null;
  let seen = 0;
  let depositOrders = 0;
  let issued = 0;
  let skipped = 0;
  let failed = 0;

  for (let page = 0; page < 20; page++) {
    const res: { data?: OrdersPage; errors?: unknown } | null = await shopifyAdminGraphql<OrdersPage>(
      ORDERS_QUERY,
      { q, after }
    );
    if (!res?.data) {
      console.error("GraphQL failed:", JSON.stringify(res).slice(0, 400));
      process.exit(1);
    }
    const nodes = res.data.orders.nodes;
    if (nodes.length === 0) break;

    for (const node of nodes) {
      seen += 1;
      const orderId = numericId(node.id);
      const json = await shopifyAdminRestJson<{ order?: ShopifyOrderPayload }>(
        `/orders/${orderId}.json`
      );
      const order = json?.order;
      if (!order || !orderHasAcademyDeposit(order)) continue;
      depositOrders += 1;
      console.log(
        `${node.name} (${orderId}) · ${order.financial_status ?? node.displayFinancialStatus} · ${
          order.email || order.customer?.email || "no-email"
        }`
      );

      if (!execute) {
        skipped += 1;
        continue;
      }

      const result = await syncAcademyDepositCampCredit(order);
      console.log(`  → ${result.action}${result.reason ? ` (${result.reason})` : ""}${
        result.error ? `: ${result.error}` : ""
      }${result.balanceCents != null ? ` · balance $${(result.balanceCents / 100).toFixed(2)}` : ""}`);
      if (result.action === "issued") issued += 1;
      else if (result.error) failed += 1;
      else skipped += 1;
    }

    if (!res.data.orders.pageInfo.hasNextPage) break;
    after = res.data.orders.pageInfo.endCursor;
  }

  console.log(
    `\nSeen ${seen} academy product orders · ${depositOrders} with deposit variant · issued ${issued} · skipped ${skipped} · failed ${failed}`
  );
  if (!execute) console.log("Dry run only. Pass --execute to issue credit.");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
