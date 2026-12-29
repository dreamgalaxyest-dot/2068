/** DG Platform Passes are priced in CloutBucks only. Change prices here and every screen follows. */
export const PASSES = {
  monthly: { id: 'monthly', label: '30-Day DG Platform Pass', days: 30, costCb: 300 },
  yearly: { id: 'yearly', label: 'Annual DG Platform Pass', days: 365, costCb: 1000 },
} as const

export type PassId = keyof typeof PASSES

export const isPassId = (value: unknown): value is PassId => value === 'monthly' || value === 'yearly'

/** A live pass can only be renewed in its last days, which also stops accidental double purchases. */
export const RENEW_WINDOW_DAYS = 7

export const formatCb = (amount: number) => `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} CB`
