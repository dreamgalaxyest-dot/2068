import type { db as database } from '@/lib/db'

export type Db = typeof database
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

function pgCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined
  const candidate = error as { code?: string; cause?: { code?: string } }
  return candidate.code ?? candidate.cause?.code
}

export function isUniqueViolation(error: unknown): boolean {
  return pgCode(error) === '23505'
}

export function isCheckViolation(error: unknown): boolean {
  return pgCode(error) === '23514'
}
