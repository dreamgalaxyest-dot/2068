/** Client-safe Prediction types and reward rules. */
export const PREDICTION_SPORTS = ['NBA', 'NFL', 'MLB', 'NHL', 'Soccer'] as const
export type PredictionSport = (typeof PREDICTION_SPORTS)[number]

export type PredictionGameStatus = 'PRE' | 'IN_PROGRESS' | 'FINAL' | 'POSTPONED' | 'CANCELED'
export type PredictionSide = 'home' | 'away'
export type PredictionPickStatus = 'PENDING' | 'CORRECT' | 'INCORRECT'

export type PredictionGameView = {
  id: string
  sport: PredictionSport
  league: string
  name: string
  awayTeam: string
  homeTeam: string
  awayLogo: string | null
  homeLogo: string | null
  awayScore: number | null
  homeScore: number | null
  status: PredictionGameStatus
  statusDetail: string
  period: number | null
  clock: string | null
  startTime: string
  locked: boolean
  winnerSide: PredictionSide | null
  homePct: number
  awayPct: number
  totalPicks: number
}

export type PredictionPickView = {
  id: string
  gameId: string
  sport: PredictionSport
  matchup: string
  side: PredictionSide
  sideLabel: string
  stakeCb: number
  pickType: 'pre' | 'live'
  srReward: number
  cbReward: number
  status: PredictionPickStatus
  srAwarded: number
  cbAwarded: number
  createdAt: string
}

export type DailyLeader = {
  rank: number
  userId: string
  tag: string
  tier: string
  wins: number
  losses: number
  sr: number
}

export type PredictionPhase = 'PRE' | 'IN_PROGRESS' | 'FINAL'

/** Free CloutBucks given for a correct pick with a 0 CB stake. */
export const FREE_PICK_CB_REWARD = 5
/** Skill Rating for a correct pre-game pick or a late live pick. */
export const SR_REWARD_PRE = 12
export const SR_REWARD_LIVE = 6
export const MAX_PREDICTION_STAKE_CB = 100_000

/** Preview reward for a pick. Staked picks return 2x the stake; free picks get FREE_PICK_CB_REWARD. */
export function pickRewards(stakeCb: number, pickType: 'pre' | 'live'): { srReward: number; cbReward: number } {
  const stake = Math.max(0, Math.floor(stakeCb))
  return {
    srReward: pickType === 'live' ? SR_REWARD_LIVE : SR_REWARD_PRE,
    cbReward: stake > 0 ? stake * 2 : FREE_PICK_CB_REWARD,
  }
}

export function phaseFromStatus(status: PredictionGameStatus): PredictionPhase | null {
  if (status === 'PRE') return 'PRE'
  if (status === 'IN_PROGRESS') return 'IN_PROGRESS'
  if (status === 'FINAL') return 'FINAL'
  return null
}
