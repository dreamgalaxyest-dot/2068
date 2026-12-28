-- DG match tickets, FAVORITE/UNDERDOG/TIE odds, hometown sync, language preference, and the 100-per-day
-- match capacity view. Built on the existing user_profiles, wallets, match_tickets and cloutbucks_ledger
-- tables (migrations 005 and 009). Safe to re-run.

-- Hometown (Profile -> matchmaking/ticket sync) and the saved UI language (Settings / Sign-In).
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS hometown text;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS preferred_language text;

-- Ticket view. SR (skill_rating) decides the odds tag: higher SR is FAVORITE, lower is UNDERDOG, equal is TIE on
-- both sides. BR (backer_rating) never affects odds. Ranks use the repo's arena tier names.
-- Drop first so re-running after 014/017 (which add columns to this view) does not fail.
DROP VIEW IF EXISTS match_tickets_view;

CREATE VIEW match_tickets_view AS
SELECT
  t.id::text                       AS id,
  t.match_id                       AS match_id,
  'DG-' || upper(left(t.id::text, 8)) AS ticket_code,
  t.game_title                     AS game_title,
  t.platform                       AS platform,
  t.wager_cloutbucks::int          AS wager_cb,
  t.status                         AS db_status,
  CASE
    WHEN t.status = 'locked' THEN 'locked_in_escrow'
    WHEN t.status = 'settled' THEN 'settled'
    ELSE t.status
  END                              AS status,
  t.locked_at                      AS created_at,
  t.settled_at                     AS settled_at,
  t.winner_id                      AS winner_id,
  t.player1_id                     AS player1_id,
  COALESCE(p1.username, 'player')  AS player1_gamertag,
  p1.hometown                      AS player1_hometown,
  COALESCE(p1.skill_rating, 500)   AS player1_sr,
  COALESCE(p1.backer_rating, 500)  AS player1_br,
  COALESCE(p1.rank_tier, 'Beggar') AS player1_tier,
  t.player2_id                     AS player2_id,
  COALESCE(p2.username, 'player')  AS player2_gamertag,
  p2.hometown                      AS player2_hometown,
  COALESCE(p2.skill_rating, 500)   AS player2_sr,
  COALESCE(p2.backer_rating, 500)  AS player2_br,
  COALESCE(p2.rank_tier, 'Beggar') AS player2_tier,
  (SELECT count(*) FROM match_tickets w WHERE w.status = 'settled' AND w.winner_id = t.player1_id)::int AS player1_wins,
  (SELECT count(*) FROM match_tickets l WHERE l.status = 'settled' AND l.winner_id IS NOT NULL AND l.winner_id <> t.player1_id AND (l.player1_id = t.player1_id OR l.player2_id = t.player1_id))::int AS player1_losses,
  (SELECT count(*) FROM match_tickets w WHERE w.status = 'settled' AND w.winner_id = t.player2_id)::int AS player2_wins,
  (SELECT count(*) FROM match_tickets l WHERE l.status = 'settled' AND l.winner_id IS NOT NULL AND l.winner_id <> t.player2_id AND (l.player1_id = t.player2_id OR l.player2_id = t.player2_id))::int AS player2_losses,
  CASE
    WHEN COALESCE(p1.skill_rating, 500) > COALESCE(p2.skill_rating, 500) THEN 'FAVORITE'
    WHEN COALESCE(p1.skill_rating, 500) < COALESCE(p2.skill_rating, 500) THEN 'UNDERDOG'
    ELSE 'TIE'
  END                              AS player1_odds_tag,
  CASE
    WHEN COALESCE(p2.skill_rating, 500) > COALESCE(p1.skill_rating, 500) THEN 'FAVORITE'
    WHEN COALESCE(p2.skill_rating, 500) < COALESCE(p1.skill_rating, 500) THEN 'UNDERDOG'
    ELSE 'TIE'
  END                              AS player2_odds_tag
FROM match_tickets t
LEFT JOIN user_profiles p1 ON p1.user_id = t.player1_id
LEFT JOIN user_profiles p2 ON p2.user_id = t.player2_id;

-- Daily capacity: at most 100 scheduled matches per UTC day. The day comes from the open match_wager_offers and
-- match_tickets scheduled through /api/matches/schedule (scheduled_for). Maxed days show 100/100.
CREATE TABLE IF NOT EXISTS match_schedule_slots (
  match_id      text PRIMARY KEY,
  user_id       text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  scheduled_for date NOT NULL,
  game_title    text NOT NULL DEFAULT '',
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS match_schedule_slots_day_idx ON match_schedule_slots (scheduled_for);
CREATE INDEX IF NOT EXISTS match_schedule_slots_user_idx ON match_schedule_slots (user_id, scheduled_for);

CREATE OR REPLACE VIEW daily_match_capacity AS
WITH days AS (
  SELECT generate_series(CURRENT_DATE, CURRENT_DATE + 13, interval '1 day')::date AS scheduled_date
),
booked AS (
  SELECT scheduled_for AS scheduled_date, count(*)::int AS booked_count
  FROM match_schedule_slots
  GROUP BY scheduled_for
)
SELECT
  d.scheduled_date,
  COALESCE(b.booked_count, 0)                        AS booked_count,
  GREATEST(100 - COALESCE(b.booked_count, 0), 0)     AS remaining_slots,
  COALESCE(b.booked_count, 0) >= 100                 AS is_maxed_out
FROM days d
LEFT JOIN booked b ON b.scheduled_date = d.scheduled_date;
