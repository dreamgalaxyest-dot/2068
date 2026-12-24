/**
 * Resolves the Postgres connection string used by the app (Neon / any Postgres).
 * Returns undefined when no database is configured, so callers can degrade gracefully.
 */
export function resolveConnectionString(): string | undefined {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.NEON_DATABASE_URL,
    process.env.PG_CONNECTION_STRING,
  ]
  for (const candidate of candidates) {
    const value = candidate?.trim()
    if (value) return value
  }
  return undefined
}

export function isDatabaseConfigured(): boolean {
  return Boolean(resolveConnectionString())
}
