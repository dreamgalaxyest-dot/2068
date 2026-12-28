-- Match tickets view repair, match history for recent results, and the live match feed.
-- Safe to re-run. Run after 014-match-ticket-odds.sql.

-- Ticket view: recreate with the full column set DGMatchTicket expects, including match_type, scheduled date,
-- promoted fields, avatars, hometowns, records and FAVORITE/UNDERDOG odds tags. Open tickets (no opponent yet)
-- keep their row with OPEN tags and NULL player2 fields.
DROP VIEW IF EXISTS match_tickets_view;

CREATE VIEW match_tickets_view AS
WITH ticket_stats AS (
  SELECT
    t.*,
    (SELECT count(*) FROM match_tickets w WHERE w.status = 'settled' AND w.winner_id = t.player1_id)::int AS player1_wins,
    (SELECT count(*) FROM match_tickets l WHERE l.status = 'settled' AND l.winner_id IS NOT NULL AND l.winner_id <> t.player1_id AND (l.player1_id = t.player1_id OR l.player2_id = t.player1_id))::int AS player1_losses,
    (SELECT count(*) FROM match_tickets w WHERE w.status = 'settled' AND w.winner_id = t.player2_id)::int AS player2_wins,
    (SELECT count(*) FROM match_tickets l WHERE l.status = 'settled' AND l.winner_id IS NOT NULL AND l.winner_id <> t.player2_id AND (l.player1_id = t.player2_id OR l.player2_id = t.player2_id))::int AS player2_losses
  FROM match_tickets t
)
SELECT
  t.id::text                       AS id,
  t.match_id                       AS match_id,
  'DG-' || upper(left(t.id::text, 8)) AS ticket_code,
  t.game_title                     AS game_title,
  t.platform                       AS platform,
  t.match_type                     AS match_type,
  t.wager_cloutbucks::int          AS wager_cb,
  t.status                         AS db_status,
  CASE
    WHEN t.status = 'locked' THEN 'locked_in_escrow'
    WHEN t.status = 'settled' THEN 'settled'
    ELSE t.status
  END                              AS status,
  COALESCE(t.scheduled_for, t.locked_at::date)::text AS scheduled_date,
  t.locked_at                      AS created_at,
  t.settled_at                     AS settled_at,
  t.winner_id                      AS winner_id,
  t.is_promoted                    AS is_promoted,
  t.promo_share_slug               AS promo_share_slug,
  t.player1_id                     AS player1_id,
  COALESCE(NULLIF(p1.username, ''), 'player') AS player1_gamertag,
  COALESCE(NULLIF(p1.hometown, ''), NULLIF(trim(concat_ws(', ', NULLIF(p1.city, ''), NULLIF(p1.state, ''))), '')) AS player1_hometown,
  p1.avatar_url                    AS player1_avatar,
  COALESCE(p1.skill_rating, 500)   AS player1_sr,
  COALESCE(p1.backer_rating, 500)  AS player1_br,
  COALESCE(p1.rank_tier, 'Beggar') AS player1_tier,
  (t.player1_wins::text || '-' || t.player1_losses::text) AS player1_record,
  t.player1_wins                   AS player1_wins,
  t.player1_losses                 AS player1_losses,
  NULL::int                        AS player1_score,
  t.player2_id                     AS player2_id,
  CASE WHEN t.player2_id IS NULL THEN NULL ELSE COALESCE(NULLIF(p2.username, ''), 'player') END AS player2_gamertag,
  COALESCE(NULLIF(p2.hometown, ''), NULLIF(trim(concat_ws(', ', NULLIF(p2.city, ''), NULLIF(p2.state, ''))), '')) AS player2_hometown,
  p2.avatar_url                    AS player2_avatar,
  p2.skill_rating                  AS player2_sr,
  p2.backer_rating                 AS player2_br,
  p2.rank_tier                     AS player2_tier,
  CASE WHEN t.player2_id IS NULL THEN NULL ELSE (t.player2_wins::text || '-' || t.player2_losses::text) END AS player2_record,
  t.player2_wins                   AS player2_wins,
  t.player2_losses                 AS player2_losses,
  NULL::int                        AS player2_score,
  CASE
    WHEN t.player2_id IS NULL THEN 'OPEN'
    WHEN COALESCE(p1.skill_rating, 500) > COALESCE(p2.skill_rating, 500) THEN 'FAVORITE'
    WHEN COALESCE(p1.skill_rating, 500) < COALESCE(p2.skill_rating, 500) THEN 'UNDERDOG'
    ELSE 'TIE'
  END                              AS player1_odds_tag,
  CASE
    WHEN t.player2_id IS NULL THEN 'OPEN'
    WHEN COALESCE(p2.skill_rating, 500) > COALESCE(p1.skill_rating, 500) THEN 'FAVORITE'
    WHEN COALESCE(p2.skill_rating, 500) < COALESCE(p1.skill_rating, 500) THEN 'UNDERDOG'
    ELSE 'TIE'
  END                              AS player2_odds_tag
FROM ticket_stats t
LEFT JOIN user_profiles p1 ON p1.user_id = t.player1_id
LEFT JOIN user_profiles p2 ON p2.user_id = t.player2_id;

-- Persistent match history: every completed match (lobby, arena ticket, bracket) writes one row per player so
-- "Your recent matches" and the profile history update immediately, with opponent, game, score and SR/BR/CB deltas.
CREATE TABLE IF NOT EXISTS match_history (
  id            bigserial PRIMARY KEY,
  user_id       text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  match_id      text NOT NULL,
  source        text NOT NULL DEFAULT 'lobby',
  opponent_id   text,
  opponent_name text NOT NULL DEFAULT '',
  game_title    text NOT NULL DEFAULT '',
  result        text NOT NULL DEFAULT 'W',
  score         text NOT NULL DEFAULT '',
  score_for     integer,
  score_against integer,
  sr_delta      integer NOT NULL DEFAULT 0,
  br_delta      integer NOT NULL DEFAULT 0,
  cb_delta      integer NOT NULL DEFAULT 0,
  played_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT match_history_result_chk CHECK (result IN ('W', 'L', 'D')),
  CONSTRAINT match_history_source_chk CHECK (source IN ('lobby', 'arena', 'scheduled', 'bracket'))
);
CREATE UNIQUE INDEX IF NOT EXISTS match_history_unique_idx ON match_history (user_id, match_id, source);
CREATE INDEX IF NOT EXISTS match_history_user_idx ON match_history (user_id, played_at DESC);

-- Indexes that keep the live feed and open ticket board fast.
CREATE INDEX IF NOT EXISTS match_tickets_status_idx ON match_tickets (status, locked_at DESC);
CREATE INDEX IF NOT EXISTS arena_matches_live_idx ON arena_matches (status, started_at DESC);
