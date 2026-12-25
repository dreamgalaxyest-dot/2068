-- Trophy Case holders and inductees, dual-mode live streams with chat, group Orbit rooms,
-- wallet escrow summary, presence heartbeat and squad search fields. Safe to re-run.

-- Trophy Case -------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS championship_holders (
  award_key        text PRIMARY KEY,
  holder_user_id   text REFERENCES "user"(id) ON DELETE SET NULL,
  holder_gamertag  text NOT NULL,
  awarded_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT championship_holders_key_chk CHECK (award_key IN ('world_championship_ring', 'world_championship_mvp', 'rookie_of_the_year'))
);

CREATE TABLE IF NOT EXISTS trophy_plaque_inductees (
  user_id     text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  plaque_key  text NOT NULL,
  gamertag    text NOT NULL,
  awarded_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, plaque_key),
  CONSTRAINT trophy_plaque_inductees_key_chk CHECK (plaque_key IN ('silver_nova_plaque', 'supernova_gold_plaque'))
);
CREATE INDEX IF NOT EXISTS trophy_plaque_inductees_awarded_idx ON trophy_plaque_inductees (awarded_at DESC);

-- Live streams: capture source, dual-mode streaming and two-way chat ---------------------------

ALTER TABLE live_streams ADD COLUMN IF NOT EXISTS capture_source text NOT NULL DEFAULT 'camera';
ALTER TABLE live_streams ADD COLUMN IF NOT EXISTS stream_mode text NOT NULL DEFAULT 'native';
ALTER TABLE live_streams ADD COLUMN IF NOT EXISTS external_stream_url text;
ALTER TABLE live_streams DROP CONSTRAINT IF EXISTS live_streams_capture_source_chk;
ALTER TABLE live_streams ADD CONSTRAINT live_streams_capture_source_chk
  CHECK (capture_source IN ('screen', 'screen_facecam', 'camera', 'camera_at_screen', 'external'));
ALTER TABLE live_streams DROP CONSTRAINT IF EXISTS live_streams_stream_mode_chk;
ALTER TABLE live_streams ADD CONSTRAINT live_streams_stream_mode_chk CHECK (stream_mode IN ('native', 'external'));

CREATE TABLE IF NOT EXISTS live_stream_chat (
  id              bigserial PRIMARY KEY,
  room_id         text NOT NULL,
  user_id         text REFERENCES "user"(id) ON DELETE SET NULL,
  name            text NOT NULL,
  body            text NOT NULL,
  is_broadcaster  boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT live_stream_chat_body_chk CHECK (char_length(body) BETWEEN 1 AND 500)
);
CREATE INDEX IF NOT EXISTS live_stream_chat_room_idx ON live_stream_chat (room_id, id);

-- The Orbit: group rooms alongside DMs and squad threads ----------------------------------------

ALTER TABLE orbit_threads DROP CONSTRAINT IF EXISTS orbit_threads_kind_chk;
ALTER TABLE orbit_threads ADD CONSTRAINT orbit_threads_kind_chk CHECK (kind IN ('dm', 'squad', 'group'));

-- Wallet: CloutBucks only, with the amount currently locked in active matches --------------------

CREATE OR REPLACE VIEW wallet_summary AS
SELECT
  w.user_id,
  w.cloutbucks_balance,
  COALESCE(e.locked, 0)::numeric(12, 2) AS escrow_wallet_balance
FROM wallets w
LEFT JOIN (
  SELECT uid, SUM(wager_cloutbucks) / 100.0 AS locked
  FROM (
    SELECT player1_id AS uid, wager_cloutbucks FROM match_tickets WHERE status = 'locked'
    UNION ALL
    SELECT player2_id AS uid, wager_cloutbucks FROM match_tickets WHERE status = 'locked'
  ) t
  GROUP BY uid
) e ON e.uid = w.user_id;

-- Presence heartbeat and squad search --------------------------------------------------------

ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
CREATE INDEX IF NOT EXISTS user_profiles_last_seen_idx ON user_profiles (last_seen_at DESC);

ALTER TABLE squads ADD COLUMN IF NOT EXISTS tag text;
ALTER TABLE squads ADD COLUMN IF NOT EXISTS wins integer NOT NULL DEFAULT 0;
ALTER TABLE squads ADD COLUMN IF NOT EXISTS losses integer NOT NULL DEFAULT 0;
ALTER TABLE squads ADD COLUMN IF NOT EXISTS tier text NOT NULL DEFAULT 'Bronze';
CREATE INDEX IF NOT EXISTS squads_tag_lower_idx ON squads (lower(tag));
