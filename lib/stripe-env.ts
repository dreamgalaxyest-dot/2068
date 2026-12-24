const LIVE_SECRET = /^(sk|rk)_live_/
const TEST_SECRET = /^(sk|rk)_test_/
const LIVE_PUBLISHABLE = /^pk_live_/
const TEST_PUBLISHABLE = /^pk_test_/

export type StripeEnvValue = {
  raw: string
  value: string
  hasExtraFormatting: boolean
}

/**
 * Reads a Stripe environment value and detects common Vercel paste mistakes: surrounding quotes,
 * leading/trailing spaces or newlines. We keep `raw` for the official Stripe client and expose the
 * normalized `value` for clear diagnostics without changing the official client wiring.
 */
export function readStripeEnv(name: string): StripeEnvValue {
  const raw = process.env[name] ?? ''
  const trimmed = raw.trim()
  const unquoted =
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))
      ? trimmed.slice(1, -1).trim()
      : trimmed
  return { raw, value: unquoted, hasExtraFormatting: raw !== unquoted }
}

export function isLiveStripeSecretKey(value: string): boolean {
  return LIVE_SECRET.test(value)
}

export function isTestStripeSecretKey(value: string): boolean {
  return TEST_SECRET.test(value)
}

export function isLiveStripePublishableKey(value: string): boolean {
  return LIVE_PUBLISHABLE.test(value)
}

export function isTestStripePublishableKey(value: string): boolean {
  return TEST_PUBLISHABLE.test(value)
}
