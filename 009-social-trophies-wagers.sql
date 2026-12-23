-- Friends, The Orbit (private chat + live), earned awards, spectator gifts and CloutBucks match wagers.
-- CloutBucks amounts use the same "hundredths" unit as wallets.cloutbucks_balance (100 = 1.00 CB).

CREATE TABLE IF NOT EXISTS friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  addressee_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CONSTRAINT friendships_status_chk CHECK (status IN ('pending', 'accepted')),
  CONSTRAINT friendships_not_self_chk CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS friendships_pair_idx
  ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX IF NOT EXISTS friendships_addressee_idx ON friendships (addressee_id, status);
CREATE INDEX IF NOT EXISTS friendships_requester_idx ON friendships (requester_id, status);

CREATE TABLE IF NOT EXISTS orbit_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL DEFAULT 'dm',
  name text,
  created_by text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  live_active boolean NOT NULL DEFAULT false,
  live_started_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orbit_threads_kind_chk CHECK (kind IN ('dm', 'squad'))
);

CREATE TABLE IF NOT EXISTS orbit_members (
  thread_id uuid NOT NULL REFERENCES orbit_threads(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_read_id bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (thread_id, user_id)
);
CREATE INDEX IF NOT EXISTS orbit_members_user_idx ON orbit_members (user_id);

CREATE TABLE IF NOT EXISTS orbit_messages (
  id bigserial PRIMARY KEY,
  thread_id uuid NOT NULL REFERENCES orbit_threads(id) ON DELETE CASCADE,
  user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  kind text NOT NULL DEFAULT 'text',
  body text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT orbit_messages_kind_chk CHECK (kind IN ('text', 'system', 'live', 'invite'))
);
CREATE INDEX IF NOT EXISTS orbit_messages_thread_idx ON orbit_messages (thread_id, id);

CREATE TABLE IF NOT EXISTS user_awards (
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  award_key text NOT NULL,
  awarded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, award_key)
);

CREATE TABLE IF NOT EXISTS match_gifts (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL,
  from_user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  to_user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  cloutbucks bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT match_gifts_amount_chk CHECK (cloutbucks > 0)
);
CREATE INDEX IF NOT EXISTS match_gifts_match_idx ON match_gifts (match_id, id);
CREATE INDEX IF NOT EXISTS match_gifts_to_idx ON match_gifts (to_user_id);

-- Official locked match tickets with CloutBucks wagers escrowed per side.
CREATE TABLE IF NOT EXISTS match_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id text NOT NULL UNIQUE,
  game_title text NOT NULL DEFAULT '',
  platform text NOT NULL DEFAULT '',
  player1_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  player2_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  wager_cloutbucks bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'locked',
  locked_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  winner_id text,
  CONSTRAINT match_tickets_wager_chk CHECK (wager_cloutbucks >= 0),
  CONSTRAINT match_tickets_status_chk CHECK (status IN ('locked', 'settled', 'refunded'))
);
CREATE INDEX IF NOT EXISTS match_tickets_p1_idx ON match_tickets (player1_id);
CREATE INDEX IF NOT EXISTS match_tickets_p2_idx ON match_tickets (player2_id);

CREATE TABLE IF NOT EXISTS cloutbucks_ledger (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind text NOT NULL,
  delta bigint NOT NULL,
  match_id text,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cloutbucks_ledger_kind_chk CHECK (kind IN ('wager_lock', 'wager_refund', 'wager_win', 'gift_sent', 'gift_received'))
);
CREATE INDEX IF NOT EXISTS cloutbucks_ledger_user_idx ON cloutbucks_ledger (user_id, id DESC);
