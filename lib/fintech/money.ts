import { FintechError } from '@/lib/fintech/errors'

/**
 * Money is handled as integer cents in code and as numeric(12, 2) strings at the database boundary,
 * so floating point never touches a balance.
 */
const DECIMAL = /^-?\d{1,10}(\.\d{1,2})?$/

export function parseCents(value: unknown): number {
  const text = typeof value === 'number' ? value.toFixed(2) : typeof value === 'string' ? value.trim() : ''
  if (!DECIMAL.test(text)) throw new FintechError(400, 'Enter a valid dollar amount.', 'invalid_amount')
  const negative = text.startsWith('-')
  const [whole, frac = ''] = text.replace('-', '').split('.')
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return negative ? -cents : cents
}

/** Cents from a numeric(12, 2) column value. */
export const centsFromDb = (value: string): number => parseCents(value)

/** numeric(12, 2) literal for a cents amount. */
export function dbMoney(cents: number): string {
  if (!Number.isSafeInteger(cents)) throw new FintechError(500, 'Invalid money amount.', 'invalid_amount')
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
}

export const formatCents = (cents: number) => `$${dbMoney(cents)}`

/** Positive amount that fits the numeric(12, 2) column with room to spare. */
export function parsePositiveCents(value: unknown, max = 100_000_000): number {
  const cents = parseCents(value)
  if (cents <= 0) throw new FintechError(400, 'Amount must be greater than zero.', 'invalid_amount')
  if (cents > max) throw new FintechError(400, `Amount cannot exceed ${formatCents(max)}.`, 'invalid_amount')
  return cents
}
