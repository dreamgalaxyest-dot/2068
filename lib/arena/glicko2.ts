/**
 * Glicko-2 (Glickman, 2013). Ratings are stored on the arena's display scale where a new player is 500,
 * i.e. the standard 1500 scale shifted by -1000. RD and volatility follow the original paper.
 */
export const TAU = 0.5
const SCALE = 173.7178
const DISPLAY_OFFSET = 1000
export const DEFAULT_RD = 350
export const DEFAULT_VOLATILITY = 0.06
export const MIN_RD = 30

export type GlickoPlayer = { rating: number; rd: number; volatility: number }

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI))
const expected = (mu: number, muJ: number, phiJ: number) => 1 / (1 + Math.exp(-g(phiJ) * (mu - muJ)))

/** One rating period containing a single game against `opponent`. `score` is 1 for a win, 0.5 draw, 0 loss. */
export function glicko2Update(player: GlickoPlayer, opponent: GlickoPlayer, score: 0 | 0.5 | 1): GlickoPlayer {
  const mu = (player.rating + DISPLAY_OFFSET - 1500) / SCALE
  const phi = player.rd / SCALE
  const muJ = (opponent.rating + DISPLAY_OFFSET - 1500) / SCALE
  const phiJ = opponent.rd / SCALE

  const e = expected(mu, muJ, phiJ)
  const v = 1 / (g(phiJ) ** 2 * e * (1 - e))
  const delta = v * g(phiJ) * (score - e)

  const a = Math.log(player.volatility ** 2)
  const f = (x: number) => {
    const ex = Math.exp(x)
    return (ex * (delta ** 2 - phi ** 2 - v - ex)) / (2 * (phi ** 2 + v + ex) ** 2) - (x - a) / TAU ** 2
  }

  let A = a
  let B: number
  if (delta ** 2 > phi ** 2 + v) {
    B = Math.log(delta ** 2 - phi ** 2 - v)
  } else {
    let k = 1
    while (f(a - k * TAU) < 0) k++
    B = a - k * TAU
  }
  let fA = f(A)
  let fB = f(B)
  for (let i = 0; i < 100 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA)
    const fC = f(C)
    if (fC * fB <= 0) {
      A = B
      fA = fB
    } else {
      fA /= 2
    }
    B = C
    fB = fC
  }
  const sigma = Math.exp(A / 2)

  const phiStar = Math.sqrt(phi ** 2 + sigma ** 2)
  const phiNew = 1 / Math.sqrt(1 / phiStar ** 2 + 1 / v)
  const muNew = mu + phiNew ** 2 * g(phiJ) * (score - e)

  return {
    rating: Math.round(muNew * SCALE + 1500 - DISPLAY_OFFSET),
    rd: Math.max(MIN_RD, Math.round(phiNew * SCALE * 100) / 100),
    volatility: Math.round(sigma * 1e6) / 1e6,
  }
}

/** Probability that `player` beats `opponent`, used to size matchmaking windows and sanity-check pairings. */
export function winProbability(player: GlickoPlayer, opponent: GlickoPlayer): number {
  const mu = (player.rating - opponent.rating) / SCALE
  return 1 / (1 + Math.exp(-g(opponent.rd / SCALE) * mu))
}
