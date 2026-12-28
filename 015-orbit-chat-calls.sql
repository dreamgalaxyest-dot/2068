-- Private Orbit upgrades: member presence timestamps, Orbit Live host tracking, and
-- Messenger-style 1-on-1 / group video calls with ringing, signaling and call state.
-- Safe to re-run.

-- Presence: last time a member was seen in Orbit (online dot in chats, groups and calls) ----------------
ALTER TABLE orbit_members ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
CREATE INDEX IF NOT EXISTS orbit_members_last_seen_idx ON orbit_members (last_seen_at DESC);

-- Orbit Live host ownership: the host is the member who started the live session, and the session ends
-- automatically when the host stops sending heartbeats or explicitly ends it.
ALTER TABLE orbit_threads ADD COLUMN IF NOT EXISTS live_host_id text REFERENCES "user"(id) ON DELETE SET NULL;
ALTER TABLE orbit_threads ADD COLUMN IF NOT EXISTS live_host_seen timestamptz;

-- Call announcements in the thread timeline.
ALTER TABLE orbit_messages DROP CONSTRAINT IF EXISTS orbit_messages_kind_chk;
ALTER TABLE orbit_messages ADD CONSTRAINT orbit_messages_kind_chk CHECK (kind IN ('text', 'system', 'live', 'invite', 'call'));

-- Video calls (1-on-1 and group). A call belongs to one thread; ringing until a callee accepts, then active.
CREATE TABLE IF NOT EXISTS orbit_calls (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id   uuid NOT NULL REFERENCES orbit_threads(id) ON DELETE CASCADE,
  host_id     text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  status      text NOT NULL DEFAULT 'ringing',
  created_at  timestamptz NOT NULL DEFAULT now(),
  started_at  timestamptz,
  ended_at    timestamptz,
  CONSTRAINT orbit_calls_status_chk CHECK (status IN ('ringing', 'active', 'ended'))
);
CREATE INDEX IF NOT EXISTS orbit_calls_thread_idx ON orbit_calls (thread_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orbit_calls_status_idx ON orbit_calls (status);

-- Per-call participant state: ringing -> joined / declined / left, plus live media flags for UI badges.
CREATE TABLE IF NOT EXISTS orbit_call_participants (
  call_id      uuid NOT NULL REFERENCES orbit_calls(id) ON DELETE CASCADE,
  user_id      text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  state        text NOT NULL DEFAULT 'ringing',
  mic_on       boolean NOT NULL DEFAULT true,
  camera_on    boolean NOT NULL DEFAULT true,
  joined_at    timestamptz,
  last_seen_at timestamptz,
  PRIMARY KEY (call_id, user_id),
  CONSTRAINT orbit_call_participants_state_chk CHECK (state IN ('ringing', 'joined', 'declined', 'left'))
);
CREATE INDEX IF NOT EXISTS orbit_call_participants_user_idx ON orbit_call_participants (user_id, state);

-- WebRTC signaling (offer / answer / ice) for the call mesh. Rows are short lived and deleted as they are read.
CREATE TABLE IF NOT EXISTS orbit_call_signals (
  id          bigserial PRIMARY KEY,
  call_id     uuid NOT NULL REFERENCES orbit_calls(id) ON DELETE CASCADE,
  from_user   text NOT NULL,
  to_user     text NOT NULL,
  type        text NOT NULL,
  payload     jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orbit_call_signals_type_chk CHECK (type IN ('offer', 'answer', 'ice'))
);
CREATE INDEX IF NOT EXISTS orbit_call_signals_to_idx ON orbit_call_signals (call_id, to_user, id);
