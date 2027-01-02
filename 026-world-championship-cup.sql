-- Add the World Championship Cup to the live championship holders table.
-- Safe to re-run: the key check is dropped and re-added with the cup included.

ALTER TABLE championship_holders DROP CONSTRAINT IF EXISTS championship_holders_key_chk;
ALTER TABLE championship_holders ADD CONSTRAINT championship_holders_key_chk
  CHECK (award_key IN ('world_championship_cup', 'world_championship_ring', 'world_championship_mvp', 'rookie_of_the_year'));
