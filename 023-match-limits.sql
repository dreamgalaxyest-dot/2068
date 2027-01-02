-- Host-set Player Count Required to Start and custom Min/Max backing limits.
-- Safe to re-run.

ALTER TABLE arena_matches ADD COLUMN IF NOT EXISTS players_required integer NOT NULL DEFAULT 2;
ALTER TABLE arena_matches ADD COLUMN IF NOT EXISTS min_backing_cents integer NOT NULL DEFAULT 0;
ALTER TABLE arena_matches ADD COLUMN IF NOT EXISTS max_backing_cents integer NOT NULL DEFAULT 1000000;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arena_matches_players_required_chk') THEN
    ALTER TABLE arena_matches ADD CONSTRAINT arena_matches_players_required_chk CHECK (players_required BETWEEN 2 AND 64);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arena_matches_backing_limits_chk') THEN
    ALTER TABLE arena_matches ADD CONSTRAINT arena_matches_backing_limits_chk CHECK (min_backing_cents >= 0 AND max_backing_cents >= min_backing_cents AND max_backing_cents <= 1000000);
  END IF;
END
$$;
