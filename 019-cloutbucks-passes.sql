-- Platform passes are bought with CloutBucks, so the ledger needs a kind for them.
ALTER TABLE cloutbucks_ledger DROP CONSTRAINT IF EXISTS cloutbucks_ledger_kind_chk;
ALTER TABLE cloutbucks_ledger
  ADD CONSTRAINT cloutbucks_ledger_kind_chk
  CHECK (kind IN ('wager_lock', 'wager_refund', 'wager_win', 'gift_sent', 'gift_received', 'pass_purchase'));
