import { CLOUTBUCK_UNITS, POINTS_TO_CLOUTBUCKS } from '@/lib/fintech/policy'

/**
 * The two-way SR+BR <-> CloutBucks rates, in one place so the preview, the API and the tests agree.
 *   points -> CB : each SR or BR point mints POINTS_TO_CLOUTBUCKS CB (2 points-to-CB doubles the number).
 *   CB -> points : each CB converts to 1 / POINTS_TO_CLOUTBUCKS points (so CB converts back at half).
 */
export const CB_PER_POINT = POINTS_TO_CLOUTBUCKS

/** CloutBucks minted for a number of points spent. */
export function cbForPoints(points: number): number {
  return points * CB_PER_POINT
}

/** Points granted for a number of CloutBucks spent. Whole points only; any remainder CB is not converted. */
export function pointsForCb(cb: number): number {
  return Math.floor(cb / CB_PER_POINT)
}

/** CB spent to receive `points`. The inverse of pointsForCb, rounded up so the player never gets a free point. */
export function cbNeededForPoints(points: number): number {
  return points * CB_PER_POINT
}

export const CB_UNITS = CLOUTBUCK_UNITS
