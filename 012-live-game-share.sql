-- Go Live Game Share: gameplay broadcast through the broadcaster's Twitch channel -------------------------

ALTER TABLE live_streams DROP CONSTRAINT IF EXISTS live_streams_capture_source_chk;
ALTER TABLE live_streams ADD CONSTRAINT live_streams_capture_source_chk
  CHECK (capture_source IN ('screen', 'screen_facecam', 'camera', 'camera_at_screen', 'external', 'twitch_game_share'));
ALTER TABLE live_streams DROP CONSTRAINT IF EXISTS live_streams_stream_mode_chk;
ALTER TABLE live_streams ADD CONSTRAINT live_streams_stream_mode_chk CHECK (stream_mode IN ('native', 'external', 'game_share'));
