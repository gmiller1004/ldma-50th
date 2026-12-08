/**
 * Create a $0 Shopify draft order for the Axiom Lifetime bundle after Stripe payment.
 * Uses Admin REST draft_orders with a 100% line discount so the catalog variant stays on the order.
 */

import {
  getShopifyAdminAccessToken,
  getShopifyShopDomain,
  SHOPIFY_ADMIN_REST_API_VERSION,
} from "@/lib/shopify-admin-auth";
import {
  MEMBERSHIP_BUNDLE_PRICE_CENTS,
  MEMBERSHIP_BUNDLE_TITLE,
  MEMBERSHIP_BUNDLE_VARIANT_ID,
} from "@/lib/membership-stripe-offer";

export type CreateMembershipDraftOrderInput = {
  email: string | null;
  customerName: string | null;
  stripeSessionId: string;
  stripePaymentIntentId: string | null;
  amountCents?: number;
};

export type CreateMembershipDraftOrderResult =
  | {
      ok: true;
      draftOrderId: string;
      draftOrderName: string | null;
      draftOrderStatus: string | null;
    }
  | { ok: false; error: string };

function catalogPriceDollars(amountCents: number): string {
  return (amountCents / 100).toFixed(2);
}

export async function createMembershipBundleDraftOrder(
  input: CreateMembershipDraftOrderInput
): Promise<CreateMembershipDraftOrderResult> {
  const token = await getShopifyAdminAccessToken();
  const shop = getShopifyShopDomain();
  if (!token || !shop) {
    return {
      ok: false,
      error:
        "Shopify Admin API token missing. Set SHOPIFY_ADMIN_ACCESS_TOKEN (needs write_draft_orders) or re-run Admin OAuth with that scope.",
    };
  }

  const amountCents = input.amountCents ?? MEMBERSHIP_BUNDLE_PRICE_CENTS;
  const catalogPrice = catalogPriceDollars(amountCents);
  const paymentIntent =
    input.stripePaymentIntentId?.trim() || "(pending / not on session)";
  const note = [
    "Paid via Stripe (not Shopify Checkout).",
    `Stripe PaymentIntent: ${paymentIntent}`,
    `Stripe Checkout Session: ${input.stripeSessionId}`,
    `Amount charged: $${catalogPrice} USD`,
    `Product: ${MEMBERSHIP_BUNDLE_TITLE}`,
  ].join("\n");

  const customerName = (input.customerName || "").trim();
  const noteWithName = customerName
    ? `${note}\nCustomer name: ${customerName}`
    : note;

  const body = {
    draft_order: {
      line_items: [
        {
          variant_id: Number(MEMBERSHIP_BUNDLE_VARIANT_ID),
          quantity: 1,
          applied_discount: {
            title: "Paid via Stripe",
            description: "Collected outside Shopify",
            value_type: "percentage",
            value: "100.0",
            amount: catalogPrice,
          },
        },
      ],
      note: noteWithName,
      tags: "stripe-membership,paid-externally,axiom-lifetime-bundle",
      email: input.email || undefined,
      tax_exempt: true,
    },
  };

  const url = `https://${shop}/admin/api/${SHOPIFY_ADMIN_REST_API_VERSION}/draft_orders.json`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": token,
      },
      body: JSON.stringify(body),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Shopify draft order request failed: ${msg}` };
  }

  const text = await res.text();
  if (!res.ok) {
    return {
      ok: false,
      error: `Shopify draft order HTTP ${res.status}: ${text.slice(0, 500)}`,
    };
  }

  let parsed: {
    draft_order?: { id?: number | string; name?: string; status?: string };
  };
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    return { ok: false, error: "Shopify draft order response was not JSON" };
  }

  const draft = parsed.draft_order;
  if (!draft?.id) {
    return { ok: false, error: "Shopify draft order response missing id" };
  }

  return {
    ok: true,
    draftOrderId: String(draft.id),
    draftOrderName: draft.name ?? null,
    draftOrderStatus: draft.status ?? null,
  };
}
