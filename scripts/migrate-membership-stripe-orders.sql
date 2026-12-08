-- Stripe-paid LDMA Lifetime + Axiom Lite bundle ($2,899), mirrored as $0 Shopify draft orders.
CREATE TABLE IF NOT EXISTS membership_stripe_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_email TEXT,
  customer_name TEXT,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  stripe_checkout_session_id TEXT UNIQUE,
  stripe_payment_intent_id TEXT,
  shopify_draft_order_id TEXT,
  shopify_draft_order_name TEXT,
  shopify_order_id TEXT,
  paid_at TIMESTAMPTZ,
  fulfilled_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS membership_stripe_orders_email_idx
  ON membership_stripe_orders (customer_email, status);
CREATE INDEX IF NOT EXISTS membership_stripe_orders_status_idx
  ON membership_stripe_orders (status, created_at DESC);
