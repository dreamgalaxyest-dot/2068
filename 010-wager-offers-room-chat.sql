-- Open-challenge wager offers (escrowed into the match ticket once an opponent is paired)
-- and real-time chat / gift feed for live match rooms. Run after 009-social-trophies-wagers.sql.

CREATE TABLE IF NOT EXISTS match_wager_offers (
  match_id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  cloutbucks bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT match_wager_offers_amount_chk CHECK (cloutbucks > 0)
);

CREATE TABLE IF NOT EXISTS live_room_messages (
  id bigserial PRIMARY KEY,
  room_id text NOT NULL,
  user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  name text NOT NULL,
  kind text NOT NULL DEFAULT 'chat',
  body text NOT NULL DEFAULT '',
  to_name text,
  amount bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT live_room_messages_kind_chk CHECK (kind IN ('chat', 'gift'))
);
CREATE INDEX IF NOT EXISTS live_room_messages_room_idx ON live_room_messages (room_id, id);
