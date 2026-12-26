-- DraftKings-style match tickets: an open ticket can exist before an opponent is paired, scheduled
-- matches carry their date, and the ticket view exposes win-loss records plus FAVORITE/UNDERDOG tags.
-- Safe to re-run.

ALTER TABLE match_tickets ALTER COLUMN player2_id DROP NOT NULL;

ALTER TABLE match_tickets ADD COLUMN IF NOT EXISTS match_type text NOT NULL DEFAULT '';
ALTER TABLE match_tickets ADD COLUMN IF NOT EXISTS scheduled_for date;
ALTER TABLE match_tickets ADD COLUMN IF NOT EXISTS is_promoted boolean NOT NULL DEFAULT false;
ALTER TABLE match_tickets ADD COLUMN IF NOT EXISTS promo_share_slug text;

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
  COALESCE(p1.username, 'player')  AS player1_gamertag,
  p1.hometown                      AS player1_hometown,
  COALESCE(p1.skill_rating, 500)   AS player1_sr,
  COALESCE(p1.backer_rating, 500)  AS player1_br,
  COALESCE(p1.rank_tier, 'Beggar') AS player1_tier,
  (t.player1_wins::text || '-' || t.player1_losses::text) AS player1_record,
  t.player1_wins                   AS player1_wins,
  t.player1_losses                 AS player1_losses,
  t.player2_id                     AS player2_id,
  p2.username                      AS player2_gamertag,
  p2.hometown                      AS player2_hometown,
  p2.skill_rating                  AS player2_sr,
  p2.backer_rating                 AS player2_br,
  p2.rank_tier                     AS player2_tier,
  CASE WHEN t.player2_id IS NULL THEN NULL ELSE (t.player2_wins::text || '-' || t.player2_losses::text) END AS player2_record,
  t.player2_wins                   AS player2_wins,
  t.player2_losses                 AS player2_losses,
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
