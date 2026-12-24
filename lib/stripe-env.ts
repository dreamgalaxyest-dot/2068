const LIVE_SECRET = /^(sk|rk)_live_/
const TEST_SECRET = /^(sk|rk)_test_/
const LIVE_PUBLISHABLE = /^pk_live_/
const TEST_PUBLISHABLE = /^pk_test_/
const WEBHOOK_SECRET = /^whsec_\S+$/

export type StripeEnvValue = {
  raw: string
  value: string
  hasExtraFormatting: boolean
}

/**
 * Removes surrounding whitespace, newlines and matching quotes that are commonly introduced when
 * secrets are pasted into a hosting dashboard. Stripe keys never intentionally start or end with
 * these characters, so every consumer can safely use the normalized value.
 */
export function normalizeStripeEnvValue(raw: string): string {
  const trimmed = raw.trim()
  return trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) || (trimmed.startsWith("'") && trimmed.endsWith("'")))
    ? trimmed.slice(1, -1).trim()
    : trimmed
}

export function readStripeEnv(name: string): StripeEnvValue {
  const raw = process.env[name] ?? ''
  const value = normalizeStripeEnvValue(raw)
  return { raw, value, hasExtraFormatting: raw !== value }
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

export function isStripeWebhookSecret(value: string): boolean {
  return WEBHOOK_SECRET.test(value)
}
