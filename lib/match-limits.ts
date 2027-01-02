/** Client-safe match creation limits shared by forms and server validation. */

export const PLAYER_COUNT_PRESETS = [
  { id: '1v1', label: '1v1', players: 2 },
  { id: '2v2', label: '2v2', players: 4 },
  { id: '3v3', label: '3v3', players: 6 },
  { id: '5v5', label: '5v5', players: 10 },
] as const

export const MIN_PLAYERS_REQUIRED = 2
export const MAX_PLAYERS_REQUIRED = 64
export const MAX_BACKING_DOLLARS = 10_000
export const MAX_BACKING_CENTS = MAX_BACKING_DOLLARS * 100
/** Same rate as CLOUTBUCKS_PER_DOLLAR in lib/fintech/policy.ts: 2 CloutBucks = $1 of backing. */
export const CB_PER_BACKING_DOLLAR = 2

export type PlayersRequiredResult = { value: number } | { error: string }
export type BackingLimitsResult = { minCents: number; maxCents: number } | { error: string }

/** Reads a preset id (1v1, 2v2, 3v3, 5v5) or custom player count. */
export function parsePlayersRequired(preset: unknown, custom: unknown): PlayersRequiredResult {
  const key = typeof preset === 'string' ? preset.trim().toLowerCase() : ''
  if (key && key !== 'custom') {
    const found = PLAYER_COUNT_PRESETS.find((p) => p.id === key)
    if (found) return { value: found.players }
    if (/^\d+$/.test(key)) return checkPlayers(Number(key))
    return { error: 'Choose 1v1, 2v2, 3v3, 5v5 or a custom player count.' }
  }
  const raw = typeof custom === 'string' ? custom.trim() : typeof custom === 'number' ? String(custom) : ''
  if (!/^\d+$/.test(raw)) return { error: 'Enter the custom number of players required to start.' }
  return checkPlayers(Number(raw))
}

function checkPlayers(n: number): PlayersRequiredResult {
  if (!Number.isInteger(n) || n < MIN_PLAYERS_REQUIRED || n > MAX_PLAYERS_REQUIRED) {
    return { error: `Player count required to start must be a whole number between ${MIN_PLAYERS_REQUIRED} and ${MAX_PLAYERS_REQUIRED}.` }
  }
  return { value: n }
}

/** Label for a player count: 2 -> 1v1, 4 -> 2v2, else "N players". */
export function playersRequiredLabel(players: number): string {
  const preset = PLAYER_COUNT_PRESETS.find((p) => p.players === players)
  return preset ? preset.label : `${players} players`
}

const money = (value: unknown): string => {
  if (value === undefined || value === null) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NaN'
  return typeof value === 'string' ? value.trim().replace(/^\$/, '') : 'NaN'
}

/** Host Min/Max backing limits in dollars. Both start at $0; empty fields use the defaults. */
export function parseBackingLimits(rawMin: unknown, rawMax: unknown): BackingLimitsResult {
  const minText = money(rawMin)
  const maxText = money(rawMax)
  const minDollars = minText === '' ? 0 : Number(minText)
  const maxDollars = maxText === '' ? MAX_BACKING_DOLLARS : Number(maxText)
  if (!Number.isFinite(minDollars) || !Number.isFinite(maxDollars)) {
    return { error: 'Enter valid backing limits.' }
  }
  const minCents = Math.round(minDollars * 100)
  const maxCents = Math.round(maxDollars * 100)
  if (minCents < 0) return { error: 'Minimum backing cannot be below $0.' }
  if (maxCents > MAX_BACKING_CENTS) return { error: `Maximum backing cannot be above $${MAX_BACKING_DOLLARS.toLocaleString('en-US')}.` }
  if (maxCents < minCents) return { error: 'Maximum backing must be the same as or above the minimum backing.' }
  return { minCents, maxCents }
}

/** CloutBucks wager range for a match, derived from the host's Min/Max backing limits. */
export function wagerRangeForBacking(minCents: number, maxCents: number): { minCb: number; maxCb: number } {
  return {
    minCb: Math.ceil((Math.max(0, minCents) / 100) * CB_PER_BACKING_DOLLAR),
    maxCb: Math.floor((Math.max(0, maxCents) / 100) * CB_PER_BACKING_DOLLAR),
  }
}

/** Largest CloutBucks wager a host's maximum backing allows. */
export function wagerMaxCbForBackingDollars(maxDollars: number): number {
  return Number.isFinite(maxDollars) ? Math.floor(Math.max(0, maxDollars) * CB_PER_BACKING_DOLLAR) : 0
}

/** Checks a CloutBucks wager against the host's backing limits. Zero means no wager and is always allowed. */
export function checkWagerAgainstBacking(cb: number, minCents: number, maxCents: number): { ok: true } | { error: string } {
  if (cb <= 0) return { ok: true }
  const { minCb, maxCb } = wagerRangeForBacking(minCents, maxCents)
  if (cb < minCb || cb > maxCb) {
    return {
      error: `Wager must be between ${minCb.toLocaleString('en-US')} CB and ${maxCb.toLocaleString('en-US')} CB for this match (host backing limits $${(minCents / 100).toFixed(2)}–$${(maxCents / 100).toFixed(2)}).`,
    }
  }
  return { ok: true }
}
