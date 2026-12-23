-- Neon-backed document store for the platform collections that were previously held outside Postgres
-- (users, queue, autoMatches, scheduledMatches, subscriptions, payouts, lounges, news, ...).
-- `path` is the full document path, `collection` its parent path (subcollections use slashes).
CREATE TABLE IF NOT EXISTS documents (
  path text PRIMARY KEY,
  collection text NOT NULL,
  id text NOT NULL,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS documents_collection_idx ON documents (collection);
CREATE INDEX IF NOT EXISTS documents_data_gin_idx ON documents USING gin (data jsonb_path_ops);
