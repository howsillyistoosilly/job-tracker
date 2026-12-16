CREATE TABLE IF NOT EXISTS status_events (
  id SERIAL PRIMARY KEY,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (
    status IN ('applied', 'screening', 'interview', 'offer', 'rejected', 'withdrawn')
  ),
  next_follow_up DATE,
  notes TEXT NOT NULL DEFAULT '',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_status_events_app_latest
  ON status_events (application_id, occurred_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_status_events_follow_up
  ON status_events (next_follow_up)
  WHERE next_follow_up IS NOT NULL;
