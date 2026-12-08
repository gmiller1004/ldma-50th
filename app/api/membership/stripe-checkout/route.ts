import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { hasDb } from "@/lib/db";
import {
  MEMBERSHIP_BUNDLE_PRICE_CENTS,
  MEMBERSHIP_BUNDLE_STRIPE_PAYMENT_TYPE,
  MEMBERSHIP_BUNDLE_TITLE,
  MEMBERSHIP_CHECKOUT_PATH,
  membershipStripeCheckoutEnabled,
} from "@/lib/membership-stripe-offer";
import {
  attachMembershipCheckoutSession,
  createPendingMembershipStripeOrder,
} from "@/lib/membership-stripe-orders";

/**
 * POST /api/membership/stripe-checkout
 * Body (optional): { email?: string, name?: string }
 * Starts Stripe Checkout for the $2,899 Lifetime + Axiom Lite bundle.
 * On payment, the Stripe webhook creates a $0 Shopify draft order for fulfillment.
 */
export async function POST(request: NextRequest) {
  if (!membershipStripeCheckoutEnabled()) {
    return NextResponse.json(
      { error: "Stripe membership checkout is disabled. Use Shopify cart instead." },
      { status: 503 }
    );
  }

  const secretKey = process.env.STRIPE_RESTRICTED_KEY || process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    return NextResponse.json({ error: "Payments are not configured" }, { status: 503 });
  }
  if (!hasDb()) {
    return NextResponse.json({ error: "Database not available" }, { status: 503 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    email?: unknown;
    name?: unknown;
  };
  const email =
    typeof body.email === "string" && body.email.includes("@")
      ? body.email.trim().toLowerCase()
      : null;
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : null;

  let orderId: string;
  try {
    orderId = await createPendingMembershipStripeOrder({ email, name });
  } catch (e) {
    console.error("[membership-stripe] pending order insert failed:", e);
    return NextResponse.json(
      {
        error:
          "Could not start checkout (database). Run scripts/migrate-membership-stripe-orders.sql if the table is missing.",
      },
      { status: 500 }
    );
  }

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
  const stripe = new Stripe(secretKey);
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      currency: "usd",
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: MEMBERSHIP_BUNDLE_PRICE_CENTS,
            product_data: {
              name: MEMBERSHIP_BUNDLE_TITLE,
              description:
                "LDMA Lifetime + GPAA Lifetime, Family Legacy, Garrett Axiom Lite, and Detector Academy seat (while the Dec offer lasts). Fulfillment is handled by Member Services after payment.",
            },
          },
        },
      ],
      success_url: `${baseUrl}${MEMBERSHIP_CHECKOUT_PATH}?paid=1&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}${MEMBERSHIP_CHECKOUT_PATH}?cancelled=1`,
      customer_email: email || undefined,
      billing_address_collection: "required",
      phone_number_collection: { enabled: true },
      payment_intent_data: {
        description: MEMBERSHIP_BUNDLE_TITLE,
      },
      metadata: {
        payment_type: MEMBERSHIP_BUNDLE_STRIPE_PAYMENT_TYPE,
        order_id: orderId,
      },
    });
    if (!session.url) {
      return NextResponse.json({ error: "Checkout session has no URL" }, { status: 500 });
    }
    await attachMembershipCheckoutSession(orderId, session.id);
    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("[membership-stripe] Stripe error:", e);
    return NextResponse.json({ error: "Could not start checkout. Please try again." }, { status: 500 });
  }
}
