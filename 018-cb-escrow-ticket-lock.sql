-- CloutBucks escrow ledger and "locked in stone" immutable match tickets. Safe to re-run.

ALTER TABLE match_tickets ADD COLUMN IF NOT EXISTS locked_in_stone_at timestamptz;

-- Every ticket that already has both competitors is locked from this point on.
UPDATE match_tickets
   SET locked_in_stone_at = locked_at
 WHERE player2_id IS NOT NULL AND locked_in_stone_at IS NULL;

-- Append-only record of every CB that enters or leaves a match's escrow.
CREATE TABLE IF NOT EXISTS cb_escrow_ledger (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL,
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  kind text NOT NULL,
  amount_cb bigint NOT NULL,
  balance_after numeric(14, 2),
  idempotency_key text NOT NULL,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cb_escrow_ledger_kind_chk CHECK (kind IN ('stake_lock', 'payout_release', 'refund_release')),
  CONSTRAINT cb_escrow_ledger_amount_chk CHECK (amount_cb > 0),
  CONSTRAINT cb_escrow_ledger_key_uniq UNIQUE (idempotency_key)
);
CREATE INDEX IF NOT EXISTS cb_escrow_ledger_match_idx ON cb_escrow_ledger (match_id, id);
CREATE INDEX IF NOT EXISTS cb_escrow_ledger_user_idx ON cb_escrow_ledger (user_id, id DESC);

-- Stakes are held the moment they are offered; this marks offers whose CB is already in escrow.
ALTER TABLE match_wager_offers ADD COLUMN IF NOT EXISTS escrowed boolean NOT NULL DEFAULT false;

-- Once a ticket is locked in stone, the competitors, stake and match details can never change.
-- Only the completion record (status, winner, settled_at) may be written, and only once.
CREATE OR REPLACE FUNCTION match_tickets_enforce_lock() RETURNS trigger AS $$
BEGIN
  IF OLD.locked_in_stone_at IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.locked_in_stone_at IS DISTINCT FROM OLD.locked_in_stone_at
     OR NEW.wager_cloutbucks IS DISTINCT FROM OLD.wager_cloutbucks
     OR NEW.player1_id IS DISTINCT FROM OLD.player1_id
     OR NEW.player2_id IS DISTINCT FROM OLD.player2_id
     OR NEW.game_title IS DISTINCT FROM OLD.game_title
     OR NEW.match_type IS DISTINCT FROM OLD.match_type
     OR NEW.platform IS DISTINCT FROM OLD.platform
     OR NEW.scheduled_for IS DISTINCT FROM OLD.scheduled_for THEN
    RAISE EXCEPTION 'ticket_locked_in_stone: this match ticket is locked in stone and cannot be edited';
  END IF;
  IF OLD.status <> 'locked' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.winner_id IS DISTINCT FROM OLD.winner_id) THEN
    RAISE EXCEPTION 'ticket_locked_in_stone: this match ticket is already completed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS match_tickets_lock_guard ON match_tickets;
CREATE TRIGGER match_tickets_lock_guard
  BEFORE UPDATE ON match_tickets
  FOR EACH ROW EXECUTE FUNCTION match_tickets_enforce_lock();
