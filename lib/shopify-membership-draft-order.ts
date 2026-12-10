/**
 * Create a $0 Shopify draft order for the Axiom Lifetime bundle after Stripe payment,
 * then complete it into a real (unfulfilled, paid) order for Member Services.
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

export type MembershipBillingAddress = {
  line1: string | null;
  line2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
};

export type CreateMembershipDraftOrderInput = {
  email: string | null;
  customerName: string | null;
  phone: string | null;
  billingAddress: MembershipBillingAddress | null;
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

export type CompleteMembershipDraftOrderResult =
  | {
      ok: true;
      orderId: string;
      draftOrderId: string;
      draftOrderName: string | null;
    }
  | { ok: false; error: string };

function catalogPriceDollars(amountCents: number): string {
  return (amountCents / 100).toFixed(2);
}

function splitName(full: string | null | undefined): {
  first: string;
  last: string;
  name: string;
} {
  const name = (full || "").trim();
  if (!name) return { first: "", last: "", name: "" };
  const parts = name.split(/\s+/);
  if (parts.length === 1) return { first: parts[0], last: "", name };
  return { first: parts[0], last: parts.slice(1).join(" "), name };
}

/** Map Stripe customer details → Shopify mailing address (billing or shipping). */
function shopifyMailingAddress(
  customerName: string | null,
  phone: string | null,
  billing: MembershipBillingAddress | null
): Record<string, string> | undefined {
  const { first, last, name } = splitName(customerName);
  const address1 = billing?.line1?.trim() || "";
  const city = billing?.city?.trim() || "";
  const country = billing?.country?.trim() || "";
  const hasAddress = Boolean(address1 || city || country || name || phone);
  if (!hasAddress) return undefined;

  const state = billing?.state?.trim() || "";
  const out: Record<string, string> = {};
  if (first) out.first_name = first;
  if (last) out.last_name = last;
  if (name) out.name = name;
  if (phone?.trim()) out.phone = phone.trim();
  if (address1) out.address1 = address1;
  if (billing?.line2?.trim()) out.address2 = billing.line2.trim();
  if (city) out.city = city;
  if (state) {
    // Stripe Checkout usually returns ISO subdivision codes (e.g. CA).
    if (/^[A-Za-z]{2}$/.test(state)) out.province_code = state.toUpperCase();
    else out.province = state;
  }
  if (billing?.postalCode?.trim()) out.zip = billing.postalCode.trim();
  if (country) {
    if (/^[A-Za-z]{2}$/.test(country)) {
      // Set both — some Admin REST paths drop country when only country_code is sent.
      out.country_code = country.toUpperCase();
      out.country = country.toUpperCase();
    } else {
      out.country = country;
    }
  }
  if (state && /^[A-Za-z]{2}$/.test(state) && !out.province) {
    out.province = state.toUpperCase();
  }
  return out;
}

async function adminTokenAndShop(): Promise<
  { token: string; shop: string } | { error: string }
> {
  const token = await getShopifyAdminAccessToken();
  const shop = getShopifyShopDomain();
  if (!token || !shop) {
    return {
      error:
        "Shopify Admin API token missing. Set SHOPIFY_ADMIN_ACCESS_TOKEN (needs write_draft_orders) or re-run Admin OAuth with that scope.",
    };
  }
  return { token, shop };
}

export async function createMembershipBundleDraftOrder(
  input: CreateMembershipDraftOrderInput
): Promise<CreateMembershipDraftOrderResult> {
  const auth = await adminTokenAndShop();
  if ("error" in auth) return { ok: false, error: auth.error };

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

  // Stripe Checkout collects billing only; use it for Shopify billing + shipping
  // so Member Services sees a ship-to address without a manual edit.
  const mailing_address = shopifyMailingAddress(
    input.customerName,
    input.phone,
    input.billingAddress
  );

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
      ...(mailing_address
        ? { billing_address: mailing_address, shipping_address: mailing_address }
        : {}),
    },
  };

  const url = `https://${auth.shop}/admin/api/${SHOPIFY_ADMIN_REST_API_VERSION}/draft_orders.json`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": auth.token,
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

/**
 * Complete a $0 draft into a real order marked paid (still unfulfilled for MS to ship / send contract).
 */
export async function completeMembershipDraftOrder(
  draftOrderId: string
): Promise<CompleteMembershipDraftOrderResult> {
  const auth = await adminTokenAndShop();
  if ("error" in auth) return { ok: false, error: auth.error };

  const id = draftOrderId.trim();
  if (!id) return { ok: false, error: "Missing draft order id" };

  // payment_pending=false → mark paid (Stripe already collected; line total is $0).
  const url = `https://${auth.shop}/admin/api/${SHOPIFY_ADMIN_REST_API_VERSION}/draft_orders/${encodeURIComponent(id)}/complete.json?payment_pending=false`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Access-Token": auth.token,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Shopify draft complete failed: ${msg}` };
  }

  const text = await res.text();
  if (!res.ok) {
    return {
      ok: false,
      error: `Shopify draft complete HTTP ${res.status}: ${text.slice(0, 500)}`,
    };
  }

  let parsed: {
    draft_order?: {
      id?: number | string;
      name?: string;
      order_id?: number | string | null;
      status?: string;
    };
  };
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    return { ok: false, error: "Shopify draft complete response was not JSON" };
  }

  const draft = parsed.draft_order;
  const orderId = draft?.order_id != null ? String(draft.order_id) : "";
  if (!orderId) {
    return {
      ok: false,
      error: "Shopify draft complete response missing order_id",
    };
  }

  return {
    ok: true,
    orderId,
    draftOrderId: draft?.id != null ? String(draft.id) : id,
    draftOrderName: draft?.name ?? null,
  };
}
