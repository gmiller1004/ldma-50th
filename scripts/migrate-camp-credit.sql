-- Member camp credit ledger (Stanton academy deposit → spendable site-fee credit).
-- Also allows camp_payments.method = 'credit' when credit is applied to a reservation.

CREATE TABLE IF NOT EXISTS camp_credit_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camp_slug TEXT NOT NULL,
  member_contact_id TEXT NOT NULL,
  member_number TEXT,
  member_display_name TEXT,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('issue', 'apply', 'adjust')),
  amount_cents INT NOT NULL,
  source TEXT NOT NULL,
  note TEXT,
  reservation_id UUID REFERENCES camp_reservations(id) ON DELETE SET NULL,
  payment_id UUID REFERENCES camp_payments(id) ON DELETE SET NULL,
  shopify_order_id TEXT,
  created_by_contact_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT camp_credit_ledger_amount_nonzero CHECK (amount_cents <> 0),
  CONSTRAINT camp_credit_ledger_issue_positive CHECK (entry_type <> 'issue' OR amount_cents > 0),
  CONSTRAINT camp_credit_ledger_apply_negative CHECK (entry_type <> 'apply' OR amount_cents < 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_camp_credit_shopify_order
  ON camp_credit_ledger (shopify_order_id)
  WHERE shopify_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_camp_credit_member_camp
  ON camp_credit_ledger (member_contact_id, camp_slug, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_camp_credit_camp_created
  ON camp_credit_ledger (camp_slug, created_at DESC);

ALTER TABLE camp_payments DROP CONSTRAINT IF EXISTS camp_payments_method_check;

ALTER TABLE camp_payments
  ADD CONSTRAINT camp_payments_method_check CHECK (method IN ('cash', 'card', 'check', 'credit'));
