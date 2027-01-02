-- DGE Partner Program: application, paperwork review, interview gate and Stripe checkout unlock for partner seats.
-- Safe to re-run. One application per account. Status flow:
-- UNDER_REVIEW -> INTERVIEW_APPROVED -> PAYMENT_UNLOCKED -> ACTIVE (or REJECTED at any review step).

CREATE TABLE IF NOT EXISTS partner_applications (
  user_id              text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  handle               text NOT NULL,
  email                text NOT NULL,
  platform             text NOT NULL,
  channel_url          text NOT NULL,
  avg_viewers          integer NOT NULL DEFAULT 0,
  followers            integer NOT NULL DEFAULT 0,
  weekly_hours         integer NOT NULL DEFAULT 0,
  screenshot_url       text NOT NULL,
  primary_games        text NOT NULL DEFAULT '',
  pitch                text NOT NULL DEFAULT '',
  status               text NOT NULL DEFAULT 'UNDER_REVIEW',
  interview_at         timestamptz,
  interview_method     text,
  discord_handle       text,
  admin_note           text,
  agreement_accepted_at timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT partner_applications_platform_chk CHECK (platform IN ('twitch', 'kick')),
  CONSTRAINT partner_applications_status_chk CHECK (status IN ('UNDER_REVIEW', 'INTERVIEW_APPROVED', 'PAYMENT_UNLOCKED', 'ACTIVE', 'REJECTED')),
  CONSTRAINT partner_applications_metrics_nonneg CHECK (avg_viewers >= 0 AND followers >= 0 AND weekly_hours >= 0)
);
CREATE INDEX IF NOT EXISTS partner_applications_status_idx ON partner_applications (status);
CREATE INDEX IF NOT EXISTS partner_applications_created_idx ON partner_applications (created_at DESC);
