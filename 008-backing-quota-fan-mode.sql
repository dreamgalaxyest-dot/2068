-- Daily mandatory backing quota log and Fan Mode selection.
-- Each row is one backing tap. The quota is computed from these rows for the current UTC day, so it
-- resets at midnight UTC without a cron job.
CREATE TABLE IF NOT EXISTS daily_backing_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backer_id text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  backed_user_id text NOT NULL,
  target_tier text NOT NULL,
  cents integer NOT NULL CHECK (cents > 0),
  day date NOT NULL DEFAULT ((now() AT TIME ZONE 'utc')::date),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS daily_backing_log_backer_day_idx ON daily_backing_log (backer_id, day);

-- A user who chose "Continue in Fan Mode": spectate, chat and back, but no competing.
CREATE TABLE IF NOT EXISTS fan_mode_users (
  user_id text PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  activated_at timestamptz NOT NULL DEFAULT now()
);
