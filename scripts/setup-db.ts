import { existsSync } from 'node:fs'
import { createPool, resolveConnectionString } from '../lib/db/connection'
import { runMigrations } from '../lib/db/migrate'

function loadLocalEnv() {
  for (const file of ['.env.local', '.env']) {
    if (!existsSync(file)) continue
    try {
      process.loadEnvFile(file)
      return
    } catch {
      // Try the next file; a malformed optional env file should not hide a real shell variable.
    }
  }
}

async function main() {
  loadLocalEnv()
  if (!resolveConnectionString()) {
    console.error('DATABASE_URL (or POSTGRES_URL) is not set. Add it to .env.local or your deployment environment, then run npm run db:setup again.')
    process.exitCode = 1
    return
  }

  const pool = createPool({ max: 1 })
  try {
    const client = await pool.connect()
    try {
      const { applied } = await runMigrations(client, { root: process.cwd() })
      if (applied.length === 0) console.log('Database schema is up to date (no new migrations).')
    } finally {
      client.release()
    }
    const result = await pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'",
    )
    console.log(`Database schema is ready (${result.rows[0]?.count ?? 0} tables).`)
  } finally {
    await pool.end()
  }
}

main().catch((error) => {
  console.error('Database setup failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
