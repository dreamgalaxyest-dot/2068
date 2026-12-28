-- Go Live Studio: multi-platform external streams (Twitch, YouTube, Kick) next to native WebRTC screen/camera
-- broadcasts, plus the extra columns the live studio route writes. Safe to re-run.

ALTER TABLE live_streams ADD COLUMN IF NOT EXISTS capture_source text NOT NULL DEFAULT 'screen';
ALTER TABLE live_streams ADD COLUMN IF NOT EXISTS stream_mode text NOT NULL DEFAULT 'native';
ALTER TABLE live_streams ADD COLUMN IF NOT EXISTS external_stream_url text;

-- 011/012 only allowed a few capture sources and stream modes; the studio can also announce YouTube and Kick
-- channels. Keep every legacy value so old rows stay valid.
ALTER TABLE live_streams DROP CONSTRAINT IF EXISTS live_streams_capture_source_chk;
ALTER TABLE live_streams ADD CONSTRAINT live_streams_capture_source_chk
  CHECK (capture_source IN ('screen', 'screen_facecam', 'camera', 'camera_at_screen', 'external', 'twitch', 'youtube', 'kick', 'twitch_game_share'));

ALTER TABLE live_streams DROP CONSTRAINT IF EXISTS live_streams_stream_mode_chk;
ALTER TABLE live_streams ADD CONSTRAINT live_streams_stream_mode_chk
  CHECK (stream_mode IN ('native', 'external', 'game_share'));

-- Faster lookup of the active external stream for a broadcaster (one live room per account).
CREATE INDEX IF NOT EXISTS live_streams_broadcaster_mode_idx ON live_streams (broadcaster_id, stream_mode, status);
CREATE INDEX IF NOT EXISTS live_streams_key_idx ON live_streams (stream_key);
