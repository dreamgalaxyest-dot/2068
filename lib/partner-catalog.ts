/** Client-safe Partner Program constants and labels. */
export type PartnerStatus = 'UNDER_REVIEW' | 'INTERVIEW_APPROVED' | 'PAYMENT_UNLOCKED' | 'ACTIVE' | 'REJECTED'
export type PartnerPlatform = 'twitch' | 'kick'

export type PartnerApplication = {
  userId: string
  handle: string
  email: string
  platform: PartnerPlatform
  channelUrl: string
  avgViewers: number
  followers: number
  weeklyHours: number
  screenshotUrl: string
  primaryGames: string
  pitch: string
  status: PartnerStatus
  interviewAt: string | null
  interviewMethod: string | null
  discordHandle: string | null
  adminNote: string | null
  agreementAcceptedAt: string | null
  createdAt: string
  updatedAt: string
}

export const MONTHLY_ROSTER_SEATS = 2
export const MONTHLY_TIER_PRICE = '$400/mo Performance Tier'
export const ELITE_TIER_PRICE = '$4,800/yr Tier'

export const PARTNER_MINIMUMS = {
  followersMin: 300,
  followersMax: 500,
  avgViewersMin: 15,
  avgViewersMax: 25,
  weeklyHoursMin: 25,
} as const

export const PARTNER_STATUS_LABEL: Record<PartnerStatus, string> = {
  UNDER_REVIEW: 'UNDER_REVIEW — paperwork under review',
  INTERVIEW_APPROVED: 'INTERVIEW_APPROVED — schedule your live interview',
  PAYMENT_UNLOCKED: 'PAYMENT_UNLOCKED — checkout is unlocked',
  ACTIVE: 'ACTIVE — partner seat active',
  REJECTED: 'REJECTED',
}

export const CHECKOUT_LOCK_TEXT = '🔒 Locked: Complete Twitch/Kick Metrics Review & Live Interview to Unlock'
