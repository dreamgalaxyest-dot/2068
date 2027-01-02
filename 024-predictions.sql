-- DGE Predictions for Clout: automated real-world sports predictions, auto-grading and daily SR leaderboard.
-- Data comes from ESPN public scoreboards. Safe to re-run.

CREATE TABLE IF NOT EXISTS prediction_games (
  id             text PRIMARY KEY,
  sport          text NOT NULL,
  league         text NOT NULL,
  name           text NOT NULL DEFAULT '',
  away_team      text NOT NULL,
  home_team      text NOT NULL,
  away_logo      text,
  home_logo      text,
  away_score     integer,
  home_score     integer,
  status         text NOT NULL DEFAULT 'PRE',
  status_detail  text NOT NULL DEFAULT '',
  period         integer,
  clock          text,
  start_time     timestamptz NOT NULL,
  locked         boolean NOT NULL DEFAULT false,
  winner_side    text,
  settled_at     timestamptz,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT prediction_games_status_chk CHECK (status IN ('PRE', 'IN_PROGRESS', 'FINAL', 'POSTPONED', 'CANCELED')),
  CONSTRAINT prediction_games_winner_chk CHECK (winner_side IS NULL OR winner_side IN ('home', 'away'))
);
CREATE INDEX IF NOT EXISTS prediction_games_start_idx ON prediction_games (start_time);
CREATE INDEX IF NOT EXISTS prediction_games_sport_idx ON prediction_games (sport, start_time);
CREATE INDEX IF NOT EXISTS prediction_games_unsettled_idx ON prediction_games (status) WHERE status = 'FINAL' AND settled_at IS NULL;

CREATE TABLE IF NOT EXISTS prediction_picks (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  game_id      text NOT NULL REFERENCES prediction_games(id) ON DELETE CASCADE,
  side         text NOT NULL,
  stake_cb     integer NOT NULL DEFAULT 0,
  pick_type    text NOT NULL DEFAULT 'pre',
  sr_reward    integer NOT NULL DEFAULT 0,
  cb_reward    integer NOT NULL DEFAULT 0,
  status       text NOT NULL DEFAULT 'PENDING',
  sr_awarded   integer NOT NULL DEFAULT 0,
  cb_awarded   integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  settled_at   timestamptz,
  CONSTRAINT prediction_picks_side_chk CHECK (side IN ('home', 'away')),
  CONSTRAINT prediction_picks_type_chk CHECK (pick_type IN ('pre', 'live')),
  CONSTRAINT prediction_picks_status_chk CHECK (status IN ('PENDING', 'CORRECT', 'INCORRECT')),
  CONSTRAINT prediction_picks_stake_chk CHECK (stake_cb >= 0 AND stake_cb <= 100000),
  CONSTRAINT prediction_picks_unique UNIQUE (user_id, game_id)
);
CREATE INDEX IF NOT EXISTS prediction_picks_user_idx ON prediction_picks (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS prediction_picks_game_idx ON prediction_picks (game_id);
CREATE INDEX IF NOT EXISTS prediction_picks_pending_idx ON prediction_picks (game_id) WHERE status = 'PENDING';

CREATE TABLE IF NOT EXISTS prediction_daily_sr (
  user_id    text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  day        date NOT NULL,
  sr         integer NOT NULL DEFAULT 0,
  wins       integer NOT NULL DEFAULT 0,
  losses     integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);
CREATE INDEX IF NOT EXISTS prediction_daily_sr_day_idx ON prediction_daily_sr (day, sr DESC);

-- Prediction ledger kinds for CloutBucks stakes and winnings.
ALTER TABLE cloutbucks_ledger DROP CONSTRAINT IF EXISTS cloutbucks_ledger_kind_chk;
ALTER TABLE cloutbucks_ledger ADD CONSTRAINT cloutbucks_ledger_kind_chk
  CHECK (kind IN ('wager_lock', 'wager_refund', 'wager_win', 'gift_sent', 'gift_received', 'pass_purchase', 'prediction_stake', 'prediction_win', 'prediction_refund'));
