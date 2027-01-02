-- DGE Friend FaceTime: standalone one-to-one social video/audio calls between accepted friends.
-- Independent of Orbit threads, matchmaking, match rooms and competitive state. Safe to re-run.

CREATE TABLE IF NOT EXISTS friend_calls (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caller_id        text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  callee_id        text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind             text NOT NULL DEFAULT 'video',
  status           text NOT NULL DEFAULT 'ringing',
  created_at       timestamptz NOT NULL DEFAULT now(),
  accepted_at      timestamptz,
  connected_at     timestamptz,
  ended_at         timestamptz,
  ended_by         text,
  end_reason       text,
  caller_mic_on    boolean NOT NULL DEFAULT true,
  callee_mic_on    boolean NOT NULL DEFAULT true,
  caller_camera_on boolean NOT NULL DEFAULT true,
  callee_camera_on boolean NOT NULL DEFAULT true,
  caller_seen_at   timestamptz NOT NULL DEFAULT now(),
  callee_seen_at   timestamptz,
  CONSTRAINT friend_calls_kind_chk CHECK (kind IN ('video', 'audio')),
  CONSTRAINT friend_calls_status_chk CHECK (status IN ('ringing', 'accepted', 'connecting', 'connected', 'declined', 'missed', 'ended', 'failed')),
  CONSTRAINT friend_calls_distinct_chk CHECK (caller_id <> callee_id)
);
CREATE INDEX IF NOT EXISTS friend_calls_caller_idx ON friend_calls (caller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS friend_calls_callee_idx ON friend_calls (callee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS friend_calls_active_idx ON friend_calls (status) WHERE status IN ('ringing', 'accepted', 'connecting', 'connected');

-- WebRTC signaling for one-to-one calls (offer / answer / ICE). Rows are short lived and deleted by TTL cleanup.
CREATE TABLE IF NOT EXISTS friend_call_signals (
  id         bigserial PRIMARY KEY,
  call_id    uuid NOT NULL REFERENCES friend_calls(id) ON DELETE CASCADE,
  from_user  text NOT NULL,
  to_user    text NOT NULL,
  type       text NOT NULL,
  payload    jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT friend_call_signals_type_chk CHECK (type IN ('offer', 'answer', 'ice'))
);
CREATE INDEX IF NOT EXISTS friend_call_signals_to_idx ON friend_call_signals (call_id, to_user, id);

-- Call availability preferences: Do Not Disturb and which call kinds a user accepts.
CREATE TABLE IF NOT EXISTS friend_call_settings (
  user_id     text PRIMARY KEY REFERENCES "user"(id) ON DELETE CASCADE,
  dnd         boolean NOT NULL DEFAULT false,
  allow_video boolean NOT NULL DEFAULT true,
  allow_audio boolean NOT NULL DEFAULT true,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Blocked users cannot call each other and cannot receive calls from each other.
CREATE TABLE IF NOT EXISTS user_blocks (
  blocker_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  blocked_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON user_blocks (blocked_id);
