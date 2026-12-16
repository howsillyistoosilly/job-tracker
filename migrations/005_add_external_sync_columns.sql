ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS external_source TEXT,
  ADD COLUMN IF NOT EXISTS external_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_external
  ON applications (user_id, external_source, external_id)
  WHERE external_source IS NOT NULL AND external_id IS NOT NULL;
