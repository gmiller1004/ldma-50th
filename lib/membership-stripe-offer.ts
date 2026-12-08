import {
  LDMA_AXIOM_LITE_BUNDLE_PRODUCT_ID,
} from "@/lib/membership-bundle-config";

/** Stripe Checkout metadata.payment_type for the $2,899 Lifetime + Axiom Lite bundle. */
export const MEMBERSHIP_BUNDLE_STRIPE_PAYMENT_TYPE = "membership_axiom_bundle";

export const MEMBERSHIP_BUNDLE_PRICE_CENTS = 289_900;

export const MEMBERSHIP_BUNDLE_PRODUCT_ID = LDMA_AXIOM_LITE_BUNDLE_PRODUCT_ID;

/** Shopify Admin REST variant id (numeric). */
export const MEMBERSHIP_BUNDLE_VARIANT_ID = "43112492957767";

export const MEMBERSHIP_BUNDLE_TITLE =
  "LDMA Lifetime Bundle — Garrett Axiom Lite";

export const MEMBERSHIP_CHECKOUT_PATH = "/memberships";

export function membershipStripeCheckoutEnabled(): boolean {
  const mode = (process.env.NEXT_PUBLIC_MEMBERSHIP_CHECKOUT || "stripe")
    .trim()
    .toLowerCase();
  return mode !== "shopify";
}
