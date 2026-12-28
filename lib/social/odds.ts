export type OddsTag = 'FAVORITE' | 'UNDERDOG' | 'EVEN' | 'OPEN'

export type SideOdds = {
  tag: OddsTag
  /** American moneyline, e.g. -145 or +125. 100 means even. */
  american: number
  label: string
}

/** Win probability from skill ratings (Elo curve, 400-point scale). */
export function winProbability(mine: number, theirs: number): number {
  return 1 / (1 + 10 ** ((theirs - mine) / 400))
}

/** Rounds to the nearest 5 like a sportsbook line and keeps the line outside the -100..+100 dead zone. */
function toAmerican(probability: number): number {
  const p = Math.min(0.95, Math.max(0.05, probability))
  const raw = p >= 0.5 ? -(p / (1 - p)) * 100 : ((1 - p) / p) * 100
  const rounded = Math.round(raw / 5) * 5
  if (rounded > -100 && rounded < 100) return 100
  return rounded
}

export function formatAmerican(american: number): string {
  return american > 0 ? `+${american}` : `${american}`
}

/** Odds for both competitors, derived only from their live SR ratings. */
export function matchOdds(sr1: number | null | undefined, sr2: number | null | undefined): [SideOdds, SideOdds] {
  if (sr2 === null || sr2 === undefined) {
    const open: SideOdds = { tag: 'OPEN', american: 100, label: 'OPEN' }
    return [open, open]
  }
  const a = Number(sr1 ?? 500)
  const b = Number(sr2)
  const line1 = a === b ? 100 : toAmerican(winProbability(a, b))
  const line2 = a === b ? 100 : toAmerican(winProbability(b, a))
  const side = (american: number, mine: number, theirs: number): SideOdds => {
    const tag: OddsTag = mine === theirs ? 'EVEN' : mine > theirs ? 'FAVORITE' : 'UNDERDOG'
    return { tag, american, label: tag === 'EVEN' ? `EVEN ${formatAmerican(american)}` : `${tag} ${formatAmerican(american)}` }
  }
  return [side(line1, a, b), side(line2, b, a)]
}

export const SR_WIN_AWARD = 100
export const SR_LOSS_AWARD = 25
