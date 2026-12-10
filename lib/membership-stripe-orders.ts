/**
 * Pending Stripe checkouts for the Lifetime + Axiom Lite bundle and post-payment
 * Shopify draft → completed order fulfillment.
 */

import type Stripe from "stripe";
import { sql, hasDb } from "@/lib/db";
import {
  MEMBERSHIP_BUNDLE_PRICE_CENTS,
  MEMBERSHIP_BUNDLE_STRIPE_PAYMENT_TYPE,
} from "@/lib/membership-stripe-offer";
import {
  completeMembershipDraftOrder,
  createMembershipBundleDraftOrder,
  type MembershipBillingAddress,
} from "@/lib/shopify-membership-draft-order";

export type MembershipStripeOrderRow = {
  id: string;
  customer_email: string | null;
  customer_name: string | null;
  amount_cents: number;
  status: string;
  stripe_checkout_session_id: string | null;
  stripe_payment_intent_id: string | null;
  shopify_draft_order_id: string | null;
  shopify_draft_order_name: string | null;
  shopify_order_id: string | null;
  paid_at: string | Date | null;
  fulfilled_at: string | Date | null;
  last_error: string | null;
};

export async function createPendingMembershipStripeOrder(input: {
  email: string | null;
  name: string | null;
  amountCents?: number;
}): Promise<string> {
  if (!sql) throw new Error("Database not available");
  const rows = (await sql`
    INSERT INTO membership_stripe_orders (
      customer_email, customer_name, amount_cents
    ) VALUES (
      ${input.email}, ${input.name}, ${input.amountCents ?? MEMBERSHIP_BUNDLE_PRICE_CENTS}
    )
    RETURNING id
  `) as { id: string }[];
  return rows[0].id;
}

export async function attachMembershipCheckoutSession(
  orderId: string,
  sessionId: string
): Promise<void> {
  if (!sql) return;
  await sql`
    UPDATE membership_stripe_orders
    SET stripe_checkout_session_id = ${sessionId}, updated_at = NOW()
    WHERE id = ${orderId}
  `;
}

async function loadOrder(
  orderId: string | null,
  sessionId: string
): Promise<MembershipStripeOrderRow | null> {
  if (!sql) return null;
  const rows = (await sql`
    SELECT * FROM membership_stripe_orders
    WHERE stripe_checkout_session_id = ${sessionId}
       OR (${orderId}::uuid IS NOT NULL AND id = ${orderId}::uuid)
    ORDER BY (stripe_checkout_session_id = ${sessionId}) DESC
    LIMIT 1
  `) as MembershipStripeOrderRow[];
  return rows[0] ?? null;
}

function paymentIntentIdFromSession(session: Stripe.Checkout.Session): string | null {
  const pi = session.payment_intent;
  if (!pi) return null;
  if (typeof pi === "string") return pi;
  return pi.id ?? null;
}

function billingFromSession(
  session: Stripe.Checkout.Session
): MembershipBillingAddress | null {
  const addr = session.customer_details?.address;
  if (!addr) return null;
  if (!addr.line1 && !addr.city && !addr.country && !addr.postal_code) return null;
  return {
    line1: addr.line1 ?? null,
    line2: addr.line2 ?? null,
    city: addr.city ?? null,
    state: addr.state ?? null,
    postalCode: addr.postal_code ?? null,
    country: addr.country ?? null,
  };
}

export type FulfillMembershipStripeResult = {
  found: boolean;
  fulfilled: boolean;
  draftOrderId: string | null;
  shopifyOrderId: string | null;
  errors: string[];
};

/**
 * Mark paid, create the $0 Shopify draft with Stripe customer/billing (also copied to
 * shipping for Member Services), complete it to a real paid unfulfilled order
 * (idempotent on session id / existing Shopify order).
 */
export async function fulfillMembershipStripeCheckout(
  session: Stripe.Checkout.Session
): Promise<FulfillMembershipStripeResult> {
  const errors: string[] = [];
  if (!hasDb() || !sql) {
    return {
      found: false,
      fulfilled: false,
      draftOrderId: null,
      shopifyOrderId: null,
      errors: ["Database not available"],
    };
  }

  const metadata = session.metadata as Record<string, string> | null;
  if (metadata?.payment_type && metadata.payment_type !== MEMBERSHIP_BUNDLE_STRIPE_PAYMENT_TYPE) {
    return {
      found: false,
      fulfilled: false,
      draftOrderId: null,
      shopifyOrderId: null,
      errors: ["Wrong payment_type"],
    };
  }

  const orderId = metadata?.order_id?.trim() || null;
  const order = await loadOrder(orderId, session.id);
  if (!order) {
    return {
      found: false,
      fulfilled: false,
      draftOrderId: null,
      shopifyOrderId: null,
      errors: [`membership_stripe_orders row not found for session ${session.id}`],
    };
  }

  const paymentIntentId = paymentIntentIdFromSession(session);
  const email =
    session.customer_details?.email?.trim() ||
    session.customer_email?.trim() ||
    order.customer_email;
  const name =
    session.customer_details?.name?.trim() ||
    order.customer_name;
  const phone = session.customer_details?.phone?.trim() || null;
  const billingAddress = billingFromSession(session);

  if (order.shopify_order_id) {
    await sql`
      UPDATE membership_stripe_orders SET
        status = 'fulfilled',
        stripe_payment_intent_id = COALESCE(${paymentIntentId}, stripe_payment_intent_id),
        customer_email = COALESCE(${email}, customer_email),
        customer_name = COALESCE(${name}, customer_name),
        paid_at = COALESCE(paid_at, NOW()),
        fulfilled_at = COALESCE(fulfilled_at, NOW()),
        updated_at = NOW(),
        last_error = NULL
      WHERE id = ${order.id}
    `;
    return {
      found: true,
      fulfilled: true,
      draftOrderId: order.shopify_draft_order_id,
      shopifyOrderId: order.shopify_order_id,
      errors: [],
    };
  }

  await sql`
    UPDATE membership_stripe_orders SET
      status = 'paid',
      stripe_payment_intent_id = ${paymentIntentId},
      customer_email = COALESCE(${email}, customer_email),
      customer_name = COALESCE(${name}, customer_name),
      paid_at = COALESCE(paid_at, NOW()),
      updated_at = NOW()
    WHERE id = ${order.id}
  `;

  let draftOrderId = order.shopify_draft_order_id;
  let draftOrderName = order.shopify_draft_order_name;

  if (!draftOrderId) {
    const draft = await createMembershipBundleDraftOrder({
      email,
      customerName: name,
      phone,
      billingAddress,
      stripeSessionId: session.id,
      stripePaymentIntentId: paymentIntentId,
      amountCents: order.amount_cents,
    });

    if (!draft.ok) {
      errors.push(draft.error);
      await sql`
        UPDATE membership_stripe_orders SET
          last_error = ${draft.error.slice(0, 2000)},
          updated_at = NOW()
        WHERE id = ${order.id}
      `;
      return {
        found: true,
        fulfilled: false,
        draftOrderId: null,
        shopifyOrderId: null,
        errors,
      };
    }

    draftOrderId = draft.draftOrderId;
    draftOrderName = draft.draftOrderName;
    await sql`
      UPDATE membership_stripe_orders SET
        shopify_draft_order_id = ${draftOrderId},
        shopify_draft_order_name = ${draftOrderName},
        updated_at = NOW()
      WHERE id = ${order.id}
    `;
  }

  const completed = await completeMembershipDraftOrder(draftOrderId);
  if (!completed.ok) {
    errors.push(completed.error);
    await sql`
      UPDATE membership_stripe_orders SET
        last_error = ${completed.error.slice(0, 2000)},
        updated_at = NOW()
      WHERE id = ${order.id}
    `;
    return {
      found: true,
      fulfilled: false,
      draftOrderId,
      shopifyOrderId: null,
      errors,
    };
  }

  await sql`
    UPDATE membership_stripe_orders SET
      status = 'fulfilled',
      shopify_draft_order_id = ${completed.draftOrderId},
      shopify_draft_order_name = COALESCE(${completed.draftOrderName}, ${draftOrderName}),
      shopify_order_id = ${completed.orderId},
      fulfilled_at = NOW(),
      last_error = NULL,
      updated_at = NOW()
    WHERE id = ${order.id}
  `;

  return {
    found: true,
    fulfilled: true,
    draftOrderId: completed.draftOrderId,
    shopifyOrderId: completed.orderId,
    errors: [],
  };
}
