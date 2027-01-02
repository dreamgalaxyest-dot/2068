/** Client-safe match creation limits shared by forms and server validation. */

export const PLAYER_COUNT_PRESETS = [
  { id: '1v1', label: '1v1', players: 2 },
  { id: '2v2', label: '2v2', players: 4 },
  { id: '3v3', label: '3v3', players: 6 },
  { id: '5v5', label: '5v5', players: 10 },
] as const

export const MIN_PLAYER_TARGET = 1
export const MAX_PLAYER_TARGET = 100
export const MAX_BACKING_DOLLARS = 10_000
export const MAX_BACKING_CENTS = MAX_BACKING_DOLLARS * 100
/** Same rate as CLOUTBUCKS_PER_DOLLAR in lib/fintech/policy.ts: 2 CloutBucks = $1 of backing. */
export const CB_PER_BACKING_DOLLAR = 2

export type PlayerTargetResult = { value: number } | { error: string }
export type BackingLimitsResult = { minCents: number; maxCents: number | null } | { error: string }

/** Reads the host's player count: a whole number from 1 to 100. Empty means the format default (2). */
export function parsePlayerTarget(raw: unknown, fallback = 2): PlayerTargetResult {
  const text = typeof raw === 'number' ? String(raw) : typeof raw === 'string' ? raw.trim() : ''
  if (text === '') return { value: fallback }
  if (!/^\d+$/.test(text)) {
    return { error: `Player count must be a whole number from ${MIN_PLAYER_TARGET} to ${MAX_PLAYER_TARGET}.` }
  }
  const n = Number(text)
  if (n < MIN_PLAYER_TARGET || n > MAX_PLAYER_TARGET) {
    return { error: `Player count must be a whole number from ${MIN_PLAYER_TARGET} to ${MAX_PLAYER_TARGET}.` }
  }
  return { value: n }
}

/** Label for a player count: 2 -> 1v1, 4 -> 2v2, 6 -> 3v3, 10 -> 5v5, else "N players". */
export function playerCountLabel(target: number): string {
  const preset = PLAYER_COUNT_PRESETS.find((p) => p.players === target)
  return preset ? preset.label : `${target} ${target === 1 ? 'player' : 'players'}`
}

const money = (value: unknown): string => {
  if (value === undefined || value === null) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NaN'
  return typeof value === 'string' ? value.trim().replace(/^\$/, '') : 'NaN'
}

/** Host Min/Max backing limits in dollars. Min starts at $0; an empty Max means no cap (null). */
export function parseBackingLimits(rawMin: unknown, rawMax: unknown): BackingLimitsResult {
  const minText = money(rawMin)
  const maxText = money(rawMax)
  const minDollars = minText === '' ? 0 : Number(minText)
  if (!Number.isFinite(minDollars)) return { error: 'Enter valid backing limits.' }
  const minCents = Math.round(minDollars * 100)
  if (minCents < 0) return { error: 'Minimum backing cannot be below $0.' }
  if (minCents > MAX_BACKING_CENTS) {
    return { error: `Minimum backing cannot be above $${MAX_BACKING_DOLLARS.toLocaleString('en-US')}.` }
  }
  if (maxText === '') return { minCents, maxCents: null }
  const maxDollars = Number(maxText)
  if (!Number.isFinite(maxDollars)) return { error: 'Enter valid backing limits.' }
  const maxCents = Math.round(maxDollars * 100)
  if (maxCents > MAX_BACKING_CENTS) {
    return { error: `Maximum backing cannot be above $${MAX_BACKING_DOLLARS.toLocaleString('en-US')}.` }
  }
  if (maxCents < minCents) return { error: 'Maximum backing must be the same as or above the minimum backing.' }
  return { minCents, maxCents }
}

/** CloutBucks wager range for a match, derived from the host's backing limits. A null max means no ceiling. */
export function wagerRangeForBacking(minCents: number, maxCents: number | null): { minCb: number; maxCb: number | null } {
  return {
    minCb: Math.ceil((Math.max(0, minCents) / 100) * CB_PER_BACKING_DOLLAR),
    maxCb: maxCents === null ? null : Math.floor((Math.max(0, maxCents) / 100) * CB_PER_BACKING_DOLLAR),
  }
}

/** Largest CloutBucks wager a host's maximum backing allows; empty (no cap) keeps the platform maximum. */
export function wagerMaxCbForBackingDollars(maxDollars: string | number | null | undefined, platformMaxCb = 100_000): number {
  if (maxDollars === null || maxDollars === undefined || maxDollars === '') return platformMaxCb
  const n = Number(maxDollars)
  if (!Number.isFinite(n)) return platformMaxCb
  return Math.min(platformMaxCb, Math.floor(Math.max(0, n) * CB_PER_BACKING_DOLLAR))
}

/** Checks a CloutBucks wager against the host's backing limits. Zero means no wager and is always allowed. */
export function checkWagerAgainstBacking(cb: number, minCents: number, maxCents: number | null): { ok: true } | { error: string } {
  if (cb <= 0) return { ok: true }
  const { minCb, maxCb } = wagerRangeForBacking(minCents, maxCents)
  if (cb < minCb || (maxCb !== null && cb > maxCb)) {
    const range =
      maxCb === null
        ? `at least ${minCb.toLocaleString('en-US')} CB`
        : `${minCb.toLocaleString('en-US')} CB and ${maxCb.toLocaleString('en-US')} CB`
    const backing =
      maxCents === null ? `at least $${(minCents / 100).toFixed(2)}` : `$${(minCents / 100).toFixed(2)}–$${(maxCents / 100).toFixed(2)}`
    return { error: `Wager must be between ${range} for this match (host backing limits ${backing}).` }
  }
  return { ok: true }
}
