-- Converts databases that recorded the old 023 schema (players_required, NOT NULL max_backing_cents)
-- to the current arena match limits: player_target (1-100) and nullable max_backing_cents (NULL = no cap).
-- Migration 023 was edited in place, so databases that already recorded 023 never re-run it; this file
-- carries the same guards. Safe to re-run and safe on fresh databases where 023 already used the new shape.

ALTER TABLE arena_matches DROP CONSTRAINT IF EXISTS arena_matches_players_required_chk;
ALTER TABLE arena_matches DROP CONSTRAINT IF EXISTS arena_matches_player_target_chk;
ALTER TABLE arena_matches DROP CONSTRAINT IF EXISTS arena_matches_backing_limits_chk;

ALTER TABLE arena_matches ADD COLUMN IF NOT EXISTS player_target integer NOT NULL DEFAULT 2;
ALTER TABLE arena_matches ADD COLUMN IF NOT EXISTS min_backing_cents integer NOT NULL DEFAULT 0;
ALTER TABLE arena_matches ADD COLUMN IF NOT EXISTS max_backing_cents integer;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'arena_matches' AND column_name = 'players_required'
  ) THEN
    EXECUTE 'UPDATE arena_matches SET player_target = GREATEST(1, LEAST(100, players_required))';
    EXECUTE 'ALTER TABLE arena_matches DROP COLUMN players_required';
  END IF;
END
$$;

-- Old 023 made max_backing_cents NOT NULL with a 1000000 default; turn it into a nullable cap.
ALTER TABLE arena_matches ALTER COLUMN max_backing_cents DROP NOT NULL;
ALTER TABLE arena_matches ALTER COLUMN max_backing_cents DROP DEFAULT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arena_matches_player_target_chk') THEN
    ALTER TABLE arena_matches ADD CONSTRAINT arena_matches_player_target_chk CHECK (player_target BETWEEN 1 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'arena_matches_backing_limits_chk') THEN
    ALTER TABLE arena_matches ADD CONSTRAINT arena_matches_backing_limits_chk
      CHECK (min_backing_cents >= 0 AND (max_backing_cents IS NULL OR (max_backing_cents >= min_backing_cents AND max_backing_cents <= 1000000)));
  END IF;
END
$$;
