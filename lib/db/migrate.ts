import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { MIGRATION_FILES } from './migration-files.generated'

// Fixed key for the Postgres transaction advisory lock that serializes concurrent deploys.
const MIGRATION_LOCK_ID = 6022141

export interface MigrationClient {
  query(text: string, params?: unknown[]): Promise<unknown>
}

export interface SchemaStatus {
  expected: string[]
  applied: string[]
  pending: string[]
}

async function listMigrationFiles(root: string): Promise<string[]> {
  return (await readdir(root)).filter((name) => /^\d{3}-.+\.sql$/.test(name)).sort()
}

/** Compares the migration list from the build with the rows in schema_migrations. Read-only. */
export async function checkMigrations(client: MigrationClient): Promise<SchemaStatus> {
  const expected = [...MIGRATION_FILES]
  let recorded: Set<string>
  try {
    const result = (await client.query('SELECT name FROM schema_migrations')) as { rows: Array<{ name: string }> }
    recorded = new Set(result.rows.map((row) => row.name))
  } catch (error) {
    // 42P01 = undefined_table: the tracking table does not exist yet, so no migration is recorded.
    if ((error as { code?: string } | null)?.code === '42P01') {
      return { expected, applied: [], pending: expected }
    }
    throw error
  }
  return {
    expected,
    applied: expected.filter((file) => recorded.has(file)),
    pending: expected.filter((file) => !recorded.has(file)),
  }
}

/**
 * Applies every not-yet-recorded NNN-*.sql file in the project root, in name order.
 * The whole run is one transaction: a failed migration changes nothing, stops the deploy,
 * and nothing is recorded. The transaction advisory lock works with pooled connections.
 */
export async function runMigrations(
  client: MigrationClient,
  options: { root: string; log?: (line: string) => void },
): Promise<{ applied: string[] }> {
  const { root, log = console.log } = options
  const files = await listMigrationFiles(root)
  if (files.length === 0) {
    throw new Error('No numbered SQL migration files were found in the project root.')
  }

  let applied: string[] = []
  await client.query('BEGIN')
  try {
    // One deploy migrates at a time; the lock is released on COMMIT or ROLLBACK.
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK_ID])
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    )
    const result = (await client.query('SELECT name FROM schema_migrations')) as { rows: Array<{ name: string }> }
    const recorded = new Set(result.rows.map((row) => row.name))
    applied = files.filter((file) => !recorded.has(file))

    for (const file of applied) {
      const sql = await readFile(path.join(root, file), 'utf8')
      try {
        await client.query(sql)
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file])
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        throw new Error(`${file} failed: ${message}`)
      }
    }
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    applied = []
    throw error
  }

  for (const file of applied) log(`Applied ${file}`)
  return { applied }
}
