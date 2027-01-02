import { createPool, resolveConnectionString } from '@/lib/db/connection'
import { checkMigrations } from '@/lib/db/migrate'

export const dynamic = 'force-dynamic'

function unhealthy(database: string, error: string, schema?: { expected: number; applied: number; pending: string[] }) {
  return Response.json(
    { status: 'error', database, error, ...(schema ? { schema } : {}) },
    { status: 503, headers: { 'Cache-Control': 'no-store' } },
  )
}

/** Public health check: compares the migration list from the build with the rows recorded in schema_migrations. */
export async function GET() {
  if (!resolveConnectionString()) {
    return unhealthy('not_configured', 'Database is not configured: DATABASE_URL (or POSTGRES_URL) is missing.')
  }

  const pool = createPool({ max: 1, connectionTimeoutMillis: 5000, query_timeout: 5000 })
  try {
    const client = await pool.connect()
    try {
      const { expected, applied, pending } = await checkMigrations(client)
      const schema = { expected: expected.length, applied: applied.length, pending }
      if (expected.length === 0) {
        return unhealthy('unknown', 'The migration list is missing from this build.', schema)
      }
      if (pending.length > 0) {
        return unhealthy(
          'outdated',
          `Database setup is incomplete. Missing migrations: ${pending.join(', ')}.`,
          schema,
        )
      }
      return Response.json(
        { status: 'ok', database: 'ready', schema },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    } finally {
      client.release()
    }
  } catch (error) {
    console.error('[health] database schema check failed', error)
    return unhealthy('unreachable', 'The database did not answer the schema check.')
  } finally {
    await pool.end()
  }
}
