-- Live reactions: spectators like a live match or stream with quick DG emojis.
CREATE TABLE IF NOT EXISTS live_stream_reactions (
  id          bigserial PRIMARY KEY,
  room_id     text NOT NULL,
  user_id     text,
  name        text NOT NULL,
  emoji       text NOT NULL,
  sender_key  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT live_stream_reactions_emoji_chk CHECK (emoji IN ('🌌', '🚀', '🔥', '💜', '🏆', '👏')),
  CONSTRAINT live_stream_reactions_name_chk CHECK (char_length(name) BETWEEN 1 AND 40),
  CONSTRAINT live_stream_reactions_sender_chk CHECK (char_length(sender_key) BETWEEN 1 AND 80)
);
CREATE INDEX IF NOT EXISTS live_stream_reactions_room_idx ON live_stream_reactions (room_id, id);
CREATE INDEX IF NOT EXISTS live_stream_reactions_recent_idx ON live_stream_reactions (room_id, created_at);
CREATE INDEX IF NOT EXISTS live_stream_reactions_sender_idx ON live_stream_reactions (room_id, sender_key, created_at);
