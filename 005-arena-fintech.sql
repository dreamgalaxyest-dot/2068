-- Arena wallet, escrow, matchmaking and streaming engine. Mirrors the arena section of lib/db/schema.ts.
-- Money columns are numeric(12, 2) dollars. Safe to re-run.

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id                    text PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  role                       text NOT NULL DEFAULT 'fan',
  username                   text NOT NULL,
  city                       text,
  state                      text,
  avatar_url                 text,
  kyc_status                 text NOT NULL DEFAULT 'unverified',
  stripe_identity_session_id text,
  paypal_payout_email        text,
  psn_id                     text,
  xbox_gamertag              text,
  steam_id                   text,
  skill_rating               integer NOT NULL DEFAULT 500,
  backer_rating              integer NOT NULL DEFAULT 500,
  skill_rd                   numeric(7, 2) NOT NULL DEFAULT 350,
  skill_volatility           numeric(8, 6) NOT NULL DEFAULT 0.06,
  rank_tier                  text NOT NULL DEFAULT 'Beggar',
  is_verified_creator        boolean NOT NULL DEFAULT false,
  created_at                 timestamptz NOT NULL DEFAULT now(),
  updated_at                 timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_profiles_role_chk CHECK (role IN ('competitor', 'fan')),
  CONSTRAINT user_profiles_kyc_chk CHECK (kyc_status IN ('unverified', 'pending', 'verified')),
  CONSTRAINT user_profiles_rank_chk CHECK (rank_tier IN ('Beggar', 'Commoner', 'Nobleman', 'Knight', 'Prince', 'King', 'God'))
);
CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_username_lower_idx ON user_profiles (lower(username));
CREATE INDEX IF NOT EXISTS user_profiles_matchmaking_idx ON user_profiles (skill_rating);

CREATE TABLE IF NOT EXISTS wallets (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               text NOT NULL UNIQUE REFERENCES "user" (id) ON DELETE CASCADE,
  available_balance     numeric(12, 2) NOT NULL DEFAULT 0.00,
  escrow_locked_balance numeric(12, 2) NOT NULL DEFAULT 0.00,
  cloutbucks_balance    numeric(12, 2) NOT NULL DEFAULT 0.00,
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallets_available_nonneg CHECK (available_balance >= 0),
  CONSTRAINT wallets_escrow_nonneg CHECK (escrow_locked_balance >= 0),
  CONSTRAINT wallets_cloutbucks_nonneg CHECK (cloutbucks_balance >= 0)
);

CREATE TABLE IF NOT EXISTS squads (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL,
  leader_id    text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  status       text NOT NULL DEFAULT 'pending',
  created_at   timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,
  CONSTRAINT squads_status_chk CHECK (status IN ('pending', 'active', 'disbanded'))
);
CREATE UNIQUE INDEX IF NOT EXISTS squads_name_lower_idx ON squads (lower(name));

CREATE TABLE IF NOT EXISTS squad_members (
  squad_id            uuid NOT NULL REFERENCES squads (id) ON DELETE CASCADE,
  user_id             text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  platform            text NOT NULL,
  gamertag            text NOT NULL,
  unanimous_approved  boolean NOT NULL DEFAULT false,
  declined_at         timestamptz,
  invited_at          timestamptz NOT NULL DEFAULT now(),
  responded_at        timestamptz,
  PRIMARY KEY (squad_id, user_id),
  CONSTRAINT squad_members_platform_chk CHECK (platform IN ('playstation', 'xbox', 'steam'))
);
CREATE INDEX IF NOT EXISTS squad_members_user_idx ON squad_members (user_id);

CREATE TABLE IF NOT EXISTS arena_matches (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  host_id                text NOT NULL REFERENCES "user" (id),
  mode                   text NOT NULL,
  genre                  text NOT NULL,
  game_title             text NOT NULL DEFAULT '',
  platform               text NOT NULL,
  crossplay              boolean NOT NULL DEFAULT false,
  competition_kind       text NOT NULL DEFAULT 'standard',
  split_kind             text NOT NULL DEFAULT 'flagship_70_30',
  status                 text NOT NULL DEFAULT 'open',
  stream_key             text NOT NULL UNIQUE,
  flv_playback_url       text,
  hls_playback_url       text,
  winner_id              text REFERENCES "user" (id),
  winner_side            text,
  verification_proof_url text,
  max_backers            integer NOT NULL DEFAULT 100,
  backer_count           integer NOT NULL DEFAULT 0,
  escrow_total           numeric(12, 2) NOT NULL DEFAULT 0.00,
  platform_fee           numeric(12, 2),
  winner_payout          numeric(12, 2),
  created_at             timestamptz NOT NULL DEFAULT now(),
  started_at             timestamptz,
  settled_at             timestamptz,
  CONSTRAINT arena_matches_mode_chk CHECK (mode IN ('solo', '1v1', 'team')),
  CONSTRAINT arena_matches_genre_chk CHECK (genre IN ('basketball', 'fighting', 'football', 'soccer', 'racing', 'battle_royale')),
  CONSTRAINT arena_matches_platform_chk CHECK (platform IN ('playstation', 'xbox', 'steam')),
  CONSTRAINT arena_matches_status_chk CHECK (status IN ('open', 'live', 'verifying', 'settled', 'disputed', 'cancelled')),
  CONSTRAINT arena_matches_kind_chk CHECK (competition_kind IN ('standard', 'tournament', 'world_championship')),
  CONSTRAINT arena_matches_split_chk CHECK (split_kind IN ('flagship_70_30', 'creator_90_10')),
  CONSTRAINT arena_matches_max_backers_chk CHECK (max_backers BETWEEN 1 AND 100),
  CONSTRAINT arena_matches_backer_cap_chk CHECK (backer_count <= max_backers),
  CONSTRAINT arena_matches_escrow_nonneg CHECK (escrow_total >= 0)
);
CREATE INDEX IF NOT EXISTS arena_matches_status_idx ON arena_matches (status, created_at);

CREATE TABLE IF NOT EXISTS arena_match_participants (
  match_id            uuid NOT NULL REFERENCES arena_matches (id) ON DELETE CASCADE,
  user_id             text NOT NULL REFERENCES "user" (id),
  side                text NOT NULL,
  is_captain          boolean NOT NULL DEFAULT false,
  squad_id            uuid REFERENCES squads (id),
  claimed_winner_side text,
  claim_proof_url     text,
  claimed_at          timestamptz,
  PRIMARY KEY (match_id, user_id),
  CONSTRAINT arena_match_participants_side_chk CHECK (side IN ('A', 'B'))
);
CREATE INDEX IF NOT EXISTS arena_match_participants_user_idx ON arena_match_participants (user_id);

CREATE TABLE IF NOT EXISTS arena_match_backers (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id        uuid NOT NULL REFERENCES arena_matches (id) ON DELETE CASCADE,
  backer_id       text NOT NULL REFERENCES "user" (id),
  backed_user_id  text NOT NULL REFERENCES "user" (id),
  amount          numeric(12, 2) NOT NULL,
  taps            integer NOT NULL DEFAULT 1,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT arena_match_backers_amount_pos CHECK (amount > 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS arena_match_backers_unique_idx ON arena_match_backers (match_id, backer_id);
CREATE INDEX IF NOT EXISTS arena_match_backers_backer_idx ON arena_match_backers (backer_id);

CREATE TABLE IF NOT EXISTS ledger_transactions (
  id               bigserial PRIMARY KEY,
  group_id         uuid NOT NULL,
  leg              integer NOT NULL DEFAULT 0,
  wallet_id        uuid REFERENCES wallets (id),
  account          text NOT NULL,
  transaction_type text NOT NULL,
  amount           numeric(12, 2) NOT NULL,
  balance_after    numeric(12, 2),
  match_id         uuid REFERENCES arena_matches (id),
  idempotency_key  text,
  metadata         jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ledger_transactions_account_chk CHECK (account IN ('available', 'escrow', 'cloutbucks', 'platform_revenue', 'external')),
  CONSTRAINT ledger_transactions_type_chk CHECK (transaction_type IN ('deposit', 'backing_lock', 'backing_refund', 'payout_70_30', 'payout_90_10', 'cloutbucks_convert', 'withdrawal', 'withdrawal_reversal'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ledger_transactions_idem_leg_idx ON ledger_transactions (idempotency_key, leg);
CREATE INDEX IF NOT EXISTS ledger_transactions_wallet_idx ON ledger_transactions (wallet_id, created_at);
CREATE INDEX IF NOT EXISTS ledger_transactions_group_idx ON ledger_transactions (group_id);
CREATE INDEX IF NOT EXISTS ledger_transactions_match_idx ON ledger_transactions (match_id);

CREATE TABLE IF NOT EXISTS withdrawals (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         text NOT NULL REFERENCES "user" (id),
  amount          numeric(12, 2) NOT NULL,
  status          text NOT NULL DEFAULT 'processing',
  paypal_email    text NOT NULL,
  paypal_batch_id text,
  error           text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT withdrawals_status_chk CHECK (status IN ('processing', 'sent', 'failed')),
  CONSTRAINT withdrawals_amount_pos CHECK (amount > 0)
);
CREATE INDEX IF NOT EXISTS withdrawals_user_idx ON withdrawals (user_id, created_at);

CREATE TABLE IF NOT EXISTS matchmaking_queue (
  user_id     text PRIMARY KEY REFERENCES "user" (id) ON DELETE CASCADE,
  mode        text NOT NULL,
  genre       text NOT NULL,
  platform    text NOT NULL,
  crossplay   boolean NOT NULL DEFAULT false,
  squad_id    uuid REFERENCES squads (id),
  skill_rating integer NOT NULL,
  skill_rd    numeric(7, 2) NOT NULL,
  status      text NOT NULL DEFAULT 'searching',
  match_id    uuid REFERENCES arena_matches (id),
  joined_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT matchmaking_queue_status_chk CHECK (status IN ('searching', 'matched'))
);
CREATE INDEX IF NOT EXISTS matchmaking_queue_bucket_idx ON matchmaking_queue (mode, genre, status);

CREATE TABLE IF NOT EXISTS live_streams (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id           uuid REFERENCES arena_matches (id),
  broadcaster_id     text NOT NULL REFERENCES "user" (id),
  stream_key         text NOT NULL UNIQUE,
  publish_token_hash text NOT NULL,
  status             text NOT NULL DEFAULT 'idle',
  flv_playback_url   text NOT NULL,
  hls_playback_url   text NOT NULL,
  started_at         timestamptz,
  ended_at           timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT live_streams_status_chk CHECK (status IN ('idle', 'live', 'ended'))
);
CREATE INDEX IF NOT EXISTS live_streams_status_idx ON live_streams (status);
CREATE INDEX IF NOT EXISTS live_streams_broadcaster_idx ON live_streams (broadcaster_id);

CREATE TABLE IF NOT EXISTS match_chat_messages (
  id             bigserial PRIMARY KEY,
  match_id       uuid NOT NULL REFERENCES arena_matches (id) ON DELETE CASCADE,
  user_id        text REFERENCES "user" (id),
  kind           text NOT NULL DEFAULT 'text',
  body           text NOT NULL DEFAULT '',
  attachment_url text,
  created_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT match_chat_messages_kind_chk CHECK (kind IN ('text', 'screenshot_proof', 'system'))
);
CREATE INDEX IF NOT EXISTS match_chat_messages_match_idx ON match_chat_messages (match_id, id);
