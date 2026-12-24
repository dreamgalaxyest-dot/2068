import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { createPool, resolveConnectionString } from '../lib/db/connection'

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

  const root = process.cwd()
  const files = (await readdir(root)).filter((name) => /^\d{3}-.+\.sql$/.test(name)).sort()
  if (files.length === 0) {
    console.error('No numbered SQL migration files were found in the project root.')
    process.exitCode = 1
    return
  }

  const pool = createPool({ max: 1 })
  try {
    const client = await pool.connect()
    try {
      for (const file of files) {
        const sql = await readFile(path.join(root, file), 'utf8')
        await client.query('BEGIN')
        try {
          await client.query(sql)
          await client.query('COMMIT')
          console.log(`Applied ${file}`)
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined)
          const message = error instanceof Error ? error.message : String(error)
          throw new Error(`${file} failed: ${message}`)
        }
      }
    } finally {
      client.release()
    }
    const result = await pool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = 'public'",
    )
    console.log(`Database schema is ready (${files.length} migration files, ${result.rows[0]?.count ?? 0} tables).`)
  } finally {
    await pool.end()
  }
}

main().catch((error) => {
  console.error('Database setup failed:', error instanceof Error ? error.message : error)
  process.exitCode = 1
})
