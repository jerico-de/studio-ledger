-- ============================================================
-- MIGRATION v2 — Run this in Supabase SQL Editor
-- Adds status change request approval flow + end_date tracking
-- ============================================================

-- Add end_date and approval_status to member_status
ALTER TABLE member_status
  ADD COLUMN IF NOT EXISTS end_date TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved'
    CHECK (approval_status IN ('pending', 'approved', 'rejected'));

-- Status change requests (pending approval by finance admin)
CREATE TABLE IF NOT EXISTS status_change_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  requested_status TEXT NOT NULL CHECK (requested_status IN ('active', 'inactive')),
  reason TEXT,
  approval_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_scr_user ON status_change_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_scr_approval ON status_change_requests(approval_status);

ALTER TABLE status_change_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "service_role_all" ON status_change_requests FOR ALL USING (true);
