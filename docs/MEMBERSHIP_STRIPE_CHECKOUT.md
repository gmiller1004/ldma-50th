# Membership bundle — Stripe checkout → Shopify draft order

The **$2,899 LDMA Lifetime Bundle (Garrett Axiom Lite)** is charged through **Stripe Checkout**. After `checkout.session.completed`, the webhook creates a **$0 Shopify draft order** for the same catalog variant so Member Services can fulfill without collecting payment again in Shopify.

## Flow

1. Buyer clicks **Join for $2,899** on `/memberships`.
2. `POST /api/membership/stripe-checkout` inserts a `membership_stripe_orders` row and redirects to Stripe.
3. Stripe webhook (`POST /api/webhooks/stripe`) sees `metadata.payment_type = membership_axiom_bundle`.
4. `fulfillMembershipStripeCheckout` marks the row paid and calls Admin REST `POST /draft_orders.json` with:
   - Variant `43112492957767` (Axiom Lifetime bundle)
   - **100% line discount** (order total $0)
   - **Note** including Stripe PaymentIntent id + Checkout Session id

## Ops setup

1. Run `scripts/migrate-membership-stripe-orders.sql` on the Neon DB used by the app (`STORAGE_DATABASE_URL` / `DATABASE_URL`).
2. Ensure Stripe webhook endpoint includes this app URL and the same `STRIPE_WEBHOOK_SECRET` (existing camp/dues webhook is fine).
3. Shopify Admin token must include **`write_draft_orders`**:
   - Set `SHOPIFY_ADMIN_OAUTH_SCOPES=read_products,read_all_orders,write_draft_orders` and re-auth via `/api/shopify/oauth/start`, **or**
   - Paste a private/custom app token with that scope as `SHOPIFY_ADMIN_ACCESS_TOKEN`.
4. Optional: `NEXT_PUBLIC_MEMBERSHIP_CHECKOUT=shopify` to fall back to the old cart path.

## Rollback

Set `NEXT_PUBLIC_MEMBERSHIP_CHECKOUT=shopify` and redeploy. Draft-order fulfillment only runs for Stripe sessions with `payment_type=membership_axiom_bundle`.
