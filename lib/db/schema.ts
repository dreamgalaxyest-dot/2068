import { sql } from 'drizzle-orm'
import {
  bigserial,
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'

// --- Better Auth tables (camelCase columns match Better Auth defaults) ------

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('createdAt').notNull().defaultNow(),
  updatedAt: timestamp('updatedAt').notNull().defaultNow(),
})

export const session = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expiresAt', { withTimezone: true }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
})

export const account = pgTable('account', {
  id: text('id').primaryKey(),
  accountId: text('accountId').notNull(),
  providerId: text('providerId').notNull(),
  userId: text('userId')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('accessToken'),
  refreshToken: text('refreshToken'),
  idToken: text('idToken'),
  accessTokenExpiresAt: timestamp('accessTokenExpiresAt', { withTimezone: true }),
  refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt', { withTimezone: true }),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
})

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expiresAt').notNull(),
  createdAt: timestamp('createdAt').defaultNow(),
  updatedAt: timestamp('updatedAt').defaultNow(),
})

// --- Platform sync -----------------------------------------------------------

export const linkedAccounts = pgTable('linked_accounts', {
  id: serial('id').primaryKey(),
  userId: text('userId').notNull(),
  platform: text('platform').$type<'xbox' | 'psn' | 'steam'>().notNull(),
  gamertag: text('gamertag').notNull(),
  platformUserId: text('platformUserId'),
  avatarUrl: text('avatarUrl'),
  profile: jsonb('profile').$type<Record<string, unknown>>().notNull().default({}),
  encryptedCredentials: text('encryptedCredentials'),
  status: text('status').notNull().default('linked'),
  lastError: text('lastError'),
  lastSyncedAt: timestamp('lastSyncedAt', { withTimezone: true }),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
})

export const statSnapshots = pgTable('stat_snapshots', {
  id: serial('id').primaryKey(),
  userId: text('userId').notNull(),
  linkedAccountId: integer('linkedAccountId').notNull(),
  platform: text('platform').notNull(),
  matchId: text('matchId'),
  metric: text('metric').notNull(),
  value: doublePrecision('value').notNull(),
  raw: jsonb('raw').$type<Record<string, unknown>>().notNull().default({}),
  capturedAt: timestamp('capturedAt', { withTimezone: true }).notNull().defaultNow(),
})

export const playerStats = pgTable('player_stats', {
  userId: text('userId').primaryKey(),
  wins: integer('wins').notNull().default(0),
  losses: integer('losses').notNull().default(0),
  matchesPlayed: integer('matchesPlayed').notNull().default(0),
  sr: integer('sr').notNull().default(1500),
  verifiedMatches: integer('verifiedMatches').notNull().default(0),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
})

// --- Tournaments -------------------------------------------------------------

export type VerificationStatus = 'none' | 'pending' | 'verified' | 'unverified' | 'disputed'

export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  tournamentId: text('tournamentId').notNull(),
  label: text('label').notNull(),
  round: integer('round').notNull(),
  position: integer('position').notNull(),
  status: text('status').$type<'upcoming' | 'live' | 'complete'>().notNull().default('upcoming'),
  startsAt: text('startsAt'),
  game: text('game'),
  platform: text('platform').$type<'xbox' | 'psn' | 'steam'>(),
  playerAName: text('playerAName'),
  playerASeed: integer('playerASeed'),
  playerAUserId: text('playerAUserId'),
  scoreA: integer('scoreA'),
  playerBName: text('playerBName'),
  playerBSeed: integer('playerBSeed'),
  playerBUserId: text('playerBUserId'),
  scoreB: integer('scoreB'),
  winnerSlot: text('winnerSlot').$type<'A' | 'B'>(),
  nextMatchId: text('nextMatchId'),
  nextSlot: text('nextSlot').$type<'A' | 'B'>(),
  verificationStatus: text('verificationStatus').$type<VerificationStatus>().notNull().default('none'),
  verification: jsonb('verification').$type<Record<string, unknown>>(),
  startedAt: timestamp('startedAt', { withTimezone: true }),
  endedAt: timestamp('endedAt', { withTimezone: true }),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
})

// --- WebRTC signaling --------------------------------------------------------

export const signalingMessages = pgTable('signaling_messages', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  matchId: text('matchId').notNull(),
  fromPeer: text('fromPeer').notNull(),
  toPeer: text('toPeer').notNull(),
  type: text('type').notNull(),
  payload: jsonb('payload').notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
})

export const streamPeers = pgTable('stream_peers', {
  peerId: text('peerId').primaryKey(),
  matchId: text('matchId').notNull(),
  role: text('role').$type<'competitor' | 'spectator'>().notNull(),
  userId: text('userId'),
  displayName: text('displayName').notNull(),
  streamKind: text('streamKind'),
  muted: boolean('muted').notNull().default(false),
  joinedAt: timestamp('joinedAt', { withTimezone: true }).notNull().defaultNow(),
  lastSeen: timestamp('lastSeen', { withTimezone: true }).notNull().defaultNow(),
})

export type MatchRow = typeof matches.$inferSelect
export type LinkedAccountRow = typeof linkedAccounts.$inferSelect

// --- Notifications, preferences & policy acceptance ---------------------------

export type NotificationType =
  | 'match_alert'
  | 'match_cancelled'
  | 'match_invite'
  | 'auto_match'
  | 'match_status'
  | 'backer'
  | 'membership'
  | 'refund'
  | 'rating'
  | 'payout'
  | 'announcement'
  | 'friend_call'
  | 'prediction_result'
  | 'system'

export const notifications = pgTable('notifications', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: text('userId').notNull(),
  type: text('type').$type<NotificationType>().notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  link: text('link'),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('createdAt', { withTimezone: true }).notNull().defaultNow(),
})

export type NotificationPrefs = {
  inApp: { matchAlerts: boolean; payouts: boolean; announcements: boolean }
  email: { matchAlerts: boolean; payouts: boolean; announcements: boolean }
}

export const userSettings = pgTable('user_settings', {
  userId: text('userId').primaryKey(),
  prefs: jsonb('prefs').$type<Partial<NotificationPrefs>>().notNull().default({}),
  termsAcceptedVersion: text('termsAcceptedVersion'),
  privacyAcceptedVersion: text('privacyAcceptedVersion'),
  fairPlayAcceptedVersion: text('fairPlayAcceptedVersion'),
  acceptedAt: timestamp('acceptedAt', { withTimezone: true }),
  acceptedIp: text('acceptedIp'),
  acceptedUserAgent: text('acceptedUserAgent'),
  updatedAt: timestamp('updatedAt', { withTimezone: true }).notNull().defaultNow(),
})

// --- Double-entry money ledger ----------------------------------------------

export type LedgerAccountCode =
  | 'ESCROW_HOLD'
  | 'PAYPAL_PAYOUT'
  | 'STRIPE_PAYOUT'
  | 'PLATFORM_REVENUE_CUT'

export const ledgerEntries = pgTable('ledger_entries', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  transactionId: text('transaction_id').notNull().unique(),
  matchId: text('match_id').references(() => matches.id),
  accountCode: text('account_code').$type<LedgerAccountCode>().notNull(),
  processor: text('processor').$type<'stripe' | 'paypal'>().notNull(),
  debitCents: integer('debit_cents').notNull().default(0),
  creditCents: integer('credit_cents').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const policyAcceptances = pgTable('policy_acceptances', {
  id: bigserial('id', { mode: 'number' }).primaryKey(),
  userId: text('userId').notNull(),
  termsVersion: text('termsVersion').notNull(),
  privacyVersion: text('privacyVersion').notNull(),
  fairPlayVersion: text('fairPlayVersion').notNull(),
  acceptedAt: timestamp('acceptedAt', { withTimezone: true }).notNull().defaultNow(),
  ip: text('ip'),
  userAgent: text('userAgent'),
})

// --- Arena, wallet and escrow engine ----------------------------------------
// Money columns are numeric(12, 2) dollars. The older `matches` / `ledger_entries` tables above belong to the
// bracket and weekly-payout system and are left untouched; the arena engine uses its own `arena_*` match tables.

export type ProfileRole = 'competitor' | 'fan'
export type KycStatus = 'unverified' | 'pending' | 'verified'
export type ArenaRankTier = 'Beggar' | 'Commoner' | 'Nobleman' | 'Knight' | 'Prince' | 'King' | 'God'
export type ArenaPlatform = 'playstation' | 'xbox' | 'steam'
export type ArenaMode = 'solo' | '1v1' | 'team'
export type ArenaGenre = 'basketball' | 'fighting' | 'football' | 'soccer' | 'racing' | 'battle_royale'
export type ArenaCompetitionKind = 'standard' | 'tournament' | 'world_championship'
export type ArenaSplitKind = 'flagship_70_30' | 'creator_90_10'
export type ArenaMatchStatus = 'open' | 'live' | 'verifying' | 'settled' | 'disputed' | 'cancelled'
export type LedgerAccount = 'available' | 'escrow' | 'cloutbucks' | 'platform_revenue' | 'external'
export type LedgerTransactionType =
  | 'deposit'
  | 'backing_lock'
  | 'backing_refund'
  | 'payout_70_30'
  | 'payout_90_10'
  | 'cloutbucks_convert'
  | 'withdrawal'
  | 'withdrawal_reversal'

export const userProfiles = pgTable(
  'user_profiles',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    role: text('role').$type<ProfileRole>().notNull().default('fan'),
    username: text('username').notNull(),
    city: text('city'),
    state: text('state'),
    avatarUrl: text('avatar_url'),
    kycStatus: text('kyc_status').$type<KycStatus>().notNull().default('unverified'),
    stripeIdentitySessionId: text('stripe_identity_session_id'),
    paypalPayoutEmail: text('paypal_payout_email'),
    psnId: text('psn_id'),
    xboxGamertag: text('xbox_gamertag'),
    steamId: text('steam_id'),
    skillRating: integer('skill_rating').notNull().default(500),
    backerRating: integer('backer_rating').notNull().default(500),
    skillRd: numeric('skill_rd', { precision: 7, scale: 2 }).notNull().default('350'),
    skillVolatility: numeric('skill_volatility', { precision: 8, scale: 6 }).notNull().default('0.06'),
    rankTier: text('rank_tier').$type<ArenaRankTier>().notNull().default('Beggar'),
    isVerifiedCreator: boolean('is_verified_creator').notNull().default(false),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('user_profiles_username_lower_idx').on(sql`lower(${t.username})`),
    index('user_profiles_matchmaking_idx').on(t.skillRating),
    check('user_profiles_role_chk', sql`${t.role} in ('competitor', 'fan')`),
    check('user_profiles_kyc_chk', sql`${t.kycStatus} in ('unverified', 'pending', 'verified')`),
    check(
      'user_profiles_rank_chk',
      sql`${t.rankTier} in ('Beggar', 'Commoner', 'Nobleman', 'Knight', 'Prince', 'King', 'God')`,
    ),
  ],
)

export const wallets = pgTable(
  'wallets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: 'cascade' }),
    availableBalance: numeric('available_balance', { precision: 12, scale: 2 }).notNull().default('0.00'),
    escrowLockedBalance: numeric('escrow_locked_balance', { precision: 12, scale: 2 }).notNull().default('0.00'),
    cloutbucksBalance: numeric('cloutbucks_balance', { precision: 12, scale: 2 }).notNull().default('0.00'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check('wallets_available_nonneg', sql`${t.availableBalance} >= 0`),
    check('wallets_escrow_nonneg', sql`${t.escrowLockedBalance} >= 0`),
    check('wallets_cloutbucks_nonneg', sql`${t.cloutbucksBalance} >= 0`),
  ],
)

export const squads = pgTable(
  'squads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    leaderId: text('leader_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    status: text('status').$type<'pending' | 'active' | 'disbanded'>().notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    activatedAt: timestamp('activated_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('squads_name_lower_idx').on(sql`lower(${t.name})`),
    check('squads_status_chk', sql`${t.status} in ('pending', 'active', 'disbanded')`),
  ],
)

export const squadMembers = pgTable(
  'squad_members',
  {
    squadId: uuid('squad_id')
      .notNull()
      .references(() => squads.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    platform: text('platform').$type<ArenaPlatform>().notNull(),
    gamertag: text('gamertag').notNull(),
    unanimousApproved: boolean('unanimous_approved').notNull().default(false),
    declinedAt: timestamp('declined_at', { withTimezone: true }),
    invitedAt: timestamp('invited_at', { withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.squadId, t.userId] }),
    index('squad_members_user_idx').on(t.userId),
    check('squad_members_platform_chk', sql`${t.platform} in ('playstation', 'xbox', 'steam')`),
  ],
)

export const arenaMatches = pgTable(
  'arena_matches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    hostId: text('host_id')
      .notNull()
      .references(() => user.id),
    mode: text('mode').$type<ArenaMode>().notNull(),
    genre: text('genre').$type<ArenaGenre>().notNull(),
    gameTitle: text('game_title').notNull().default(''),
    platform: text('platform').$type<ArenaPlatform>().notNull(),
    crossplay: boolean('crossplay').notNull().default(false),
    competitionKind: text('competition_kind').$type<ArenaCompetitionKind>().notNull().default('standard'),
    splitKind: text('split_kind').$type<ArenaSplitKind>().notNull().default('flagship_70_30'),
    status: text('status').$type<ArenaMatchStatus>().notNull().default('open'),
    streamKey: text('stream_key').notNull().unique(),
    flvPlaybackUrl: text('flv_playback_url'),
    hlsPlaybackUrl: text('hls_playback_url'),
    winnerId: text('winner_id').references(() => user.id),
    winnerSide: text('winner_side').$type<'A' | 'B'>(),
    verificationProofUrl: text('verification_proof_url'),
    maxBackers: integer('max_backers').notNull().default(100),
    playerTarget: integer('player_target').notNull().default(2),
    minBackingCents: integer('min_backing_cents').notNull().default(0),
    /** null means no cap. */
    maxBackingCents: integer('max_backing_cents'),
    backerCount: integer('backer_count').notNull().default(0),
    escrowTotal: numeric('escrow_total', { precision: 12, scale: 2 }).notNull().default('0.00'),
    platformFee: numeric('platform_fee', { precision: 12, scale: 2 }),
    winnerPayout: numeric('winner_payout', { precision: 12, scale: 2 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    settledAt: timestamp('settled_at', { withTimezone: true }),
  },
  (t) => [
    index('arena_matches_status_idx').on(t.status, t.createdAt),
    check('arena_matches_mode_chk', sql`${t.mode} in ('solo', '1v1', 'team')`),
    check(
      'arena_matches_genre_chk',
      sql`${t.genre} in ('basketball', 'fighting', 'football', 'soccer', 'racing', 'battle_royale')`,
    ),
    check('arena_matches_platform_chk', sql`${t.platform} in ('playstation', 'xbox', 'steam')`),
    check(
      'arena_matches_status_chk',
      sql`${t.status} in ('open', 'live', 'verifying', 'settled', 'disputed', 'cancelled')`,
    ),
    check('arena_matches_kind_chk', sql`${t.competitionKind} in ('standard', 'tournament', 'world_championship')`),
    check('arena_matches_split_chk', sql`${t.splitKind} in ('flagship_70_30', 'creator_90_10')`),
    check('arena_matches_max_backers_chk', sql`${t.maxBackers} between 1 and 100`),
    check('arena_matches_player_target_chk', sql`${t.playerTarget} between 1 and 100`),
    check(
      'arena_matches_backing_limits_chk',
      sql`${t.minBackingCents} >= 0 and (${t.maxBackingCents} is null or (${t.maxBackingCents} >= ${t.minBackingCents} and ${t.maxBackingCents} <= 1000000))`,
    ),
    check('arena_matches_backer_cap_chk', sql`${t.backerCount} <= ${t.maxBackers}`),
    check('arena_matches_escrow_nonneg', sql`${t.escrowTotal} >= 0`),
  ],
)

export const arenaMatchParticipants = pgTable(
  'arena_match_participants',
  {
    matchId: uuid('match_id')
      .notNull()
      .references(() => arenaMatches.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    side: text('side').$type<'A' | 'B'>().notNull(),
    isCaptain: boolean('is_captain').notNull().default(false),
    squadId: uuid('squad_id').references(() => squads.id),
    claimedWinnerSide: text('claimed_winner_side').$type<'A' | 'B'>(),
    claimProofUrl: text('claim_proof_url'),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.userId] }),
    index('arena_match_participants_user_idx').on(t.userId),
    check('arena_match_participants_side_chk', sql`${t.side} in ('A', 'B')`),
  ],
)

export const arenaMatchBackers = pgTable(
  'arena_match_backers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => arenaMatches.id, { onDelete: 'cascade' }),
    backerId: text('backer_id')
      .notNull()
      .references(() => user.id),
    backedUserId: text('backed_user_id')
      .notNull()
      .references(() => user.id),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    taps: integer('taps').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('arena_match_backers_unique_idx').on(t.matchId, t.backerId),
    index('arena_match_backers_backer_idx').on(t.backerId),
    check('arena_match_backers_amount_pos', sql`${t.amount} > 0`),
  ],
)

export const ledgerTransactions = pgTable(
  'ledger_transactions',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    /** Every posting is a group of legs whose signed amounts sum to zero (double entry). */
    groupId: uuid('group_id').notNull(),
    leg: integer('leg').notNull().default(0),
    walletId: uuid('wallet_id').references(() => wallets.id),
    account: text('account').$type<LedgerAccount>().notNull(),
    transactionType: text('transaction_type').$type<LedgerTransactionType>().notNull(),
    /** Positive increases the named account, negative decreases it. */
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 12, scale: 2 }),
    matchId: uuid('match_id').references(() => arenaMatches.id),
    idempotencyKey: text('idempotency_key'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('ledger_transactions_idem_leg_idx').on(t.idempotencyKey, t.leg),
    index('ledger_transactions_wallet_idx').on(t.walletId, t.createdAt),
    index('ledger_transactions_group_idx').on(t.groupId),
    index('ledger_transactions_match_idx').on(t.matchId),
    check(
      'ledger_transactions_account_chk',
      sql`${t.account} in ('available', 'escrow', 'cloutbucks', 'platform_revenue', 'external')`,
    ),
    check(
      'ledger_transactions_type_chk',
      sql`${t.transactionType} in ('deposit', 'backing_lock', 'backing_refund', 'payout_70_30', 'payout_90_10', 'cloutbucks_convert', 'withdrawal', 'withdrawal_reversal')`,
    ),
  ],
)

export const withdrawals = pgTable(
  'withdrawals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    status: text('status').$type<'processing' | 'sent' | 'failed'>().notNull().default('processing'),
    paypalEmail: text('paypal_email').notNull(),
    paypalBatchId: text('paypal_batch_id'),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('withdrawals_user_idx').on(t.userId, t.createdAt),
    check('withdrawals_status_chk', sql`${t.status} in ('processing', 'sent', 'failed')`),
    check('withdrawals_amount_pos', sql`${t.amount} > 0`),
  ],
)

export const matchmakingQueue = pgTable(
  'matchmaking_queue',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    mode: text('mode').$type<ArenaMode>().notNull(),
    genre: text('genre').$type<ArenaGenre>().notNull(),
    platform: text('platform').$type<ArenaPlatform>().notNull(),
    crossplay: boolean('crossplay').notNull().default(false),
    squadId: uuid('squad_id').references(() => squads.id),
    skillRating: integer('skill_rating').notNull(),
    skillRd: numeric('skill_rd', { precision: 7, scale: 2 }).notNull(),
    status: text('status').$type<'searching' | 'matched'>().notNull().default('searching'),
    matchId: uuid('match_id').references(() => arenaMatches.id),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('matchmaking_queue_bucket_idx').on(t.mode, t.genre, t.status),
    check('matchmaking_queue_status_chk', sql`${t.status} in ('searching', 'matched')`),
  ],
)

export const liveStreams = pgTable(
  'live_streams',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    matchId: uuid('match_id').references(() => arenaMatches.id),
    broadcasterId: text('broadcaster_id')
      .notNull()
      .references(() => user.id),
    /** Public path id used in playback URLs. The publish secret is never stored, only its hash. */
    streamKey: text('stream_key').notNull().unique(),
    publishTokenHash: text('publish_token_hash').notNull(),
    status: text('status').$type<'idle' | 'live' | 'ended'>().notNull().default('idle'),
    flvPlaybackUrl: text('flv_playback_url').notNull(),
    hlsPlaybackUrl: text('hls_playback_url').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('live_streams_status_idx').on(t.status),
    index('live_streams_broadcaster_idx').on(t.broadcasterId),
    check('live_streams_status_chk', sql`${t.status} in ('idle', 'live', 'ended')`),
  ],
)

export const matchChatMessages = pgTable(
  'match_chat_messages',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => arenaMatches.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => user.id),
    kind: text('kind').$type<'text' | 'screenshot_proof' | 'system'>().notNull().default('text'),
    body: text('body').notNull().default(''),
    attachmentUrl: text('attachment_url'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('match_chat_messages_match_idx').on(t.matchId, t.id),
    check('match_chat_messages_kind_chk', sql`${t.kind} in ('text', 'screenshot_proof', 'system')`),
  ],
)

/** One row per backing tap, used for the daily mandatory backing quota. Created in 008-backing-quota-fan-mode.sql. */
export const dailyBackingLog = pgTable(
  'daily_backing_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    backerId: text('backer_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    backedUserId: text('backed_user_id').notNull(),
    targetTier: text('target_tier').notNull(),
    cents: integer('cents').notNull(),
    day: text('day').notNull().default(sql`((now() AT TIME ZONE 'utc')::date)`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('daily_backing_log_backer_day_idx').on(t.backerId, t.day)],
)
