-- Member-only Stanton detector training (Gold Trails–style) session registrations.
-- Cap enforced in app; unique active row per member per session.
CREATE TABLE IF NOT EXISTS stanton_detector_training_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL,
  member_contact_id TEXT NOT NULL,
  member_number TEXT,
  member_name TEXT,
  member_email TEXT,
  status TEXT NOT NULL CHECK (status IN ('registered', 'waitlist', 'cancelled')),
  camp_reservation_id UUID,
  waitlist_position INTEGER,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS stanton_detector_training_active_member_uidx
  ON stanton_detector_training_registrations (session_id, member_contact_id)
  WHERE status IN ('registered', 'waitlist');

CREATE INDEX IF NOT EXISTS stanton_detector_training_session_status_idx
  ON stanton_detector_training_registrations (session_id, status, created_at);

CREATE INDEX IF NOT EXISTS stanton_detector_training_member_idx
  ON stanton_detector_training_registrations (member_contact_id);

-- Staff can mark a registered member's guest (+1). Counts toward session capacity.
ALTER TABLE stanton_detector_training_registrations
  ADD COLUMN IF NOT EXISTS plus_one BOOLEAN NOT NULL DEFAULT FALSE;
