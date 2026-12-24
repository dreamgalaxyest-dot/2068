import { pgTable, text, boolean, timestamp, integer, serial, bigserial, uuid, jsonb, numeric, doublePrecision, real, date, smallint, bigint } from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name"),
  email: text("email"),
  emailVerified: boolean("emailVerified"),
  image: text("image"),
  createdAt: timestamp("createdAt"),
  updatedAt: timestamp("updatedAt"),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp({ withTimezone: true }),
  token: text("token"),
  createdAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
  ipAddress: text("ipAddress"),
  userAgent: text("userAgent"),
  userId: text("userId"),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("accountId"),
  providerId: text("providerId"),
  userId: text("userId"),
  accessToken: text("accessToken"),
  refreshToken: text("refreshToken"),
  idToken: text("idToken"),
  accessTokenExpiresAt: timestamp({ withTimezone: true }),
  refreshTokenExpiresAt: timestamp({ withTimezone: true }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier"),
  value: text("value"),
  expiresAt: timestamp("expiresAt"),
  createdAt: timestamp("createdAt"),
  updatedAt: timestamp("updatedAt"),
});

export const linkedAccounts = pgTable("linked_accounts", {
  id: serial.primaryKey(),
  userId: text("userId"),
  platform: text("platform"),
  gamertag: text("gamertag"),
  platformUserId: text("platformUserId"),
  avatarUrl: text("avatarUrl"),
  profile: jsonb("profile"),
  encryptedCredentials: text("encryptedCredentials"),
  status: text("status"),
  lastError: text("lastError"),
  lastSyncedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
});

export const statSnapshots = pgTable("stat_snapshots", {
  id: serial.primaryKey(),
  userId: text("userId"),
  linkedAccountId: integer("linkedAccountId"),
  platform: text("platform"),
  matchId: text("matchId"),
  metric: text("metric"),
  value: doublePrecision("value"),
  raw: jsonb("raw"),
  capturedAt: timestamp({ withTimezone: true }),
});

export const playerStats = pgTable("player_stats", {
  userId: text("userId").primaryKey(),
  wins: integer("wins"),
  losses: integer("losses"),
  matchesPlayed: integer("matchesPlayed"),
  sr: integer("sr"),
  verifiedMatches: integer("verifiedMatches"),
  updatedAt: timestamp({ withTimezone: true }),
});

export const matches = pgTable("matches", {
  id: text("id").primaryKey(),
  tournamentId: text("tournamentId"),
  label: text("label"),
  round: integer("round"),
  position: integer("position"),
  status: text("status"),
  startsAt: text("startsAt"),
  game: text("game"),
  platform: text("platform"),
  playerAName: text("playerAName"),
  playerASeed: integer("playerASeed"),
  playerAUserId: text("playerAUserId"),
  scoreA: integer("scoreA"),
  playerBName: text("playerBName"),
  playerBSeed: integer("playerBSeed"),
  playerBUserId: text("playerBUserId"),
  scoreB: integer("scoreB"),
  winnerSlot: text("winnerSlot"),
  nextMatchId: text("nextMatchId"),
  nextSlot: text("nextSlot"),
  verificationStatus: text("verificationStatus"),
  verification: jsonb("verification"),
  startedAt: timestamp({ withTimezone: true }),
  endedAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
});

export const signalingMessages = pgTable("signaling_messages", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  matchId: text("matchId"),
  fromPeer: text("fromPeer"),
  toPeer: text("toPeer"),
  type: text("type"),
  payload: jsonb("payload"),
  createdAt: timestamp({ withTimezone: true }),
});

export const streamPeers = pgTable("stream_peers", {
  peerId: text("peerId").primaryKey(),
  matchId: text("matchId"),
  role: text("role"),
  userId: text("userId"),
  displayName: text("displayName"),
  streamKind: text("streamKind"),
  muted: boolean("muted"),
  joinedAt: timestamp({ withTimezone: true }),
  lastSeen: timestamp({ withTimezone: true }),
});

export const notifications = pgTable("notifications", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  userId: text("userId"),
  type: text("type"),
  title: text("title"),
  message: text("message"),
  link: text("link"),
  read: boolean("read"),
  createdAt: timestamp({ withTimezone: true }),
});

export const userSettings = pgTable("user_settings", {
  userId: text("userId").primaryKey(),
  prefs: jsonb("prefs"),
  termsAcceptedVersion: text("termsAcceptedVersion"),
  privacyAcceptedVersion: text("privacyAcceptedVersion"),
  fairPlayAcceptedVersion: text("fairPlayAcceptedVersion"),
  acceptedAt: timestamp({ withTimezone: true }),
  acceptedIp: text("acceptedIp"),
  acceptedUserAgent: text("acceptedUserAgent"),
  updatedAt: timestamp({ withTimezone: true }),
});

export const policyAcceptances = pgTable("policy_acceptances", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  userId: text("userId"),
  termsVersion: text("termsVersion"),
  privacyVersion: text("privacyVersion"),
  fairPlayVersion: text("fairPlayVersion"),
  acceptedAt: timestamp({ withTimezone: true }),
  ip: text("ip"),
  userAgent: text("userAgent"),
});

export const twoFactor = pgTable("twoFactor", {
  id: text("id").primaryKey(),
  secret: text("secret"),
  backupCodes: text("backupCodes"),
  userId: text("userId"),
  verified: boolean("verified"),
  failedVerificationCount: integer("failedVerificationCount"),
  lockedUntil: timestamp({ withTimezone: true }),
});

export const identityVerifications = pgTable("identity_verifications", {
  userId: text("userId").primaryKey(),
  ssnHash: text("ssnHash"),
  last4: text("last4"),
  verifiedAt: timestamp({ withTimezone: true }),
});

export const identityAttempts = pgTable("identity_attempts", {
  userId: text("userId").primaryKey(),
  attempts: integer("attempts"),
  windowStart: timestamp({ withTimezone: true }),
});

export const ledgerEntries = pgTable("ledger_entries", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  transactionId: text("transaction_id"),
  matchId: text("match_id"),
  accountCode: text("account_code"),
  processor: text("processor"),
  debitCents: integer("debit_cents"),
  creditCents: integer("credit_cents"),
  createdAt: timestamp({ withTimezone: true }),
});

export const userProfiles = pgTable("user_profiles", {
  userId: text("user_id").primaryKey(),
  role: text("role"),
  username: text("username"),
  city: text("city"),
  state: text("state"),
  avatarUrl: text("avatar_url"),
  kycStatus: text("kyc_status"),
  stripeIdentitySessionId: text("stripe_identity_session_id"),
  paypalPayoutEmail: text("paypal_payout_email"),
  psnId: text("psn_id"),
  xboxGamertag: text("xbox_gamertag"),
  steamId: text("steam_id"),
  skillRating: integer("skill_rating"),
  backerRating: integer("backer_rating"),
  skillRd: numeric("skill_rd"),
  skillVolatility: numeric("skill_volatility"),
  rankTier: text("rank_tier"),
  isVerifiedCreator: boolean("is_verified_creator"),
  createdAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
});

export const wallets = pgTable("wallets", {
  id: uuid("id").primaryKey(),
  userId: text("user_id"),
  availableBalance: numeric("available_balance"),
  escrowLockedBalance: numeric("escrow_locked_balance"),
  cloutbucksBalance: numeric("cloutbucks_balance"),
  updatedAt: timestamp({ withTimezone: true }),
});

export const squads = pgTable("squads", {
  id: uuid("id").primaryKey(),
  name: text("name"),
  leaderId: text("leader_id"),
  status: text("status"),
  createdAt: timestamp({ withTimezone: true }),
  activatedAt: timestamp({ withTimezone: true }),
});

export const squadMembers = pgTable("squad_members", {
  squadId: uuid("squad_id"),
  userId: text("user_id"),
  platform: text("platform"),
  gamertag: text("gamertag"),
  unanimousApproved: boolean("unanimous_approved"),
  declinedAt: timestamp({ withTimezone: true }),
  invitedAt: timestamp({ withTimezone: true }),
  respondedAt: timestamp({ withTimezone: true }),
});

export const arenaMatches = pgTable("arena_matches", {
  id: uuid("id").primaryKey(),
  hostId: text("host_id"),
  mode: text("mode"),
  genre: text("genre"),
  gameTitle: text("game_title"),
  platform: text("platform"),
  crossplay: boolean("crossplay"),
  competitionKind: text("competition_kind"),
  splitKind: text("split_kind"),
  status: text("status"),
  streamKey: text("stream_key"),
  flvPlaybackUrl: text("flv_playback_url"),
  hlsPlaybackUrl: text("hls_playback_url"),
  winnerId: text("winner_id"),
  winnerSide: text("winner_side"),
  verificationProofUrl: text("verification_proof_url"),
  maxBackers: integer("max_backers"),
  backerCount: integer("backer_count"),
  escrowTotal: numeric("escrow_total"),
  platformFee: numeric("platform_fee"),
  winnerPayout: numeric("winner_payout"),
  createdAt: timestamp({ withTimezone: true }),
  startedAt: timestamp({ withTimezone: true }),
  settledAt: timestamp({ withTimezone: true }),
});

export const arenaMatchParticipants = pgTable("arena_match_participants", {
  matchId: uuid("match_id"),
  userId: text("user_id"),
  side: text("side"),
  isCaptain: boolean("is_captain"),
  squadId: uuid("squad_id"),
  claimedWinnerSide: text("claimed_winner_side"),
  claimProofUrl: text("claim_proof_url"),
  claimedAt: timestamp({ withTimezone: true }),
});

export const arenaMatchBackers = pgTable("arena_match_backers", {
  id: uuid("id").primaryKey(),
  matchId: uuid("match_id"),
  backerId: text("backer_id"),
  backedUserId: text("backed_user_id"),
  amount: numeric("amount"),
  taps: integer("taps"),
  createdAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
});

export const ledgerTransactions = pgTable("ledger_transactions", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  groupId: uuid("group_id"),
  leg: integer("leg"),
  walletId: uuid("wallet_id"),
  account: text("account"),
  transactionType: text("transaction_type"),
  amount: numeric("amount"),
  balanceAfter: numeric("balance_after"),
  matchId: uuid("match_id"),
  idempotencyKey: text("idempotency_key"),
  metadata: jsonb("metadata"),
  createdAt: timestamp({ withTimezone: true }),
});

export const withdrawals = pgTable("withdrawals", {
  id: uuid("id").primaryKey(),
  userId: text("user_id"),
  amount: numeric("amount"),
  status: text("status"),
  paypalEmail: text("paypal_email"),
  paypalBatchId: text("paypal_batch_id"),
  error: text("error"),
  createdAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
});

export const matchmakingQueue = pgTable("matchmaking_queue", {
  userId: text("user_id").primaryKey(),
  mode: text("mode"),
  genre: text("genre"),
  platform: text("platform"),
  crossplay: boolean("crossplay"),
  squadId: uuid("squad_id"),
  skillRating: integer("skill_rating"),
  skillRd: numeric("skill_rd"),
  status: text("status"),
  matchId: uuid("match_id"),
  joinedAt: timestamp({ withTimezone: true }),
});

export const liveStreams = pgTable("live_streams", {
  id: uuid("id").primaryKey(),
  matchId: uuid("match_id"),
  broadcasterId: text("broadcaster_id"),
  streamKey: text("stream_key"),
  publishTokenHash: text("publish_token_hash"),
  status: text("status"),
  flvPlaybackUrl: text("flv_playback_url"),
  hlsPlaybackUrl: text("hls_playback_url"),
  startedAt: timestamp({ withTimezone: true }),
  endedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }),
});

export const matchChatMessages = pgTable("match_chat_messages", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  matchId: uuid("match_id"),
  userId: text("user_id"),
  kind: text("kind"),
  body: text("body"),
  attachmentUrl: text("attachment_url"),
  createdAt: timestamp({ withTimezone: true }),
});

export const documents = pgTable("documents", {
  path: text("path").primaryKey(),
  collection: text("collection"),
  id: text("id"),
  data: jsonb("data"),
  createdAt: timestamp({ withTimezone: true }),
  updatedAt: timestamp({ withTimezone: true }),
});

export const passkey = pgTable("passkey", {
  id: text("id").primaryKey(),
  name: text("name"),
  publicKey: text("publicKey"),
  userId: text("userId"),
  credentialID: text("credentialID"),
  counter: integer("counter"),
  deviceType: text("deviceType"),
  backedUp: boolean("backedUp"),
  transports: text("transports"),
  createdAt: timestamp({ withTimezone: true }),
  aaguid: text("aaguid"),
});

export const dailyBackingLog = pgTable("daily_backing_log", {
  id: uuid("id").primaryKey(),
  backerId: text("backer_id"),
  backedUserId: text("backed_user_id"),
  targetTier: text("target_tier"),
  cents: integer("cents"),
  day: date("day"),
  createdAt: timestamp({ withTimezone: true }),
});

export const fanModeUsers = pgTable("fan_mode_users", {
  userId: text("user_id").primaryKey(),
  activatedAt: timestamp({ withTimezone: true }),
});

export const friendships = pgTable("friendships", {
  id: uuid("id").primaryKey(),
  requesterId: text("requester_id"),
  addresseeId: text("addressee_id"),
  status: text("status"),
  createdAt: timestamp({ withTimezone: true }),
  respondedAt: timestamp({ withTimezone: true }),
});

export const orbitThreads = pgTable("orbit_threads", {
  id: uuid("id").primaryKey(),
  kind: text("kind"),
  name: text("name"),
  createdBy: text("created_by"),
  liveActive: boolean("live_active"),
  liveStartedAt: timestamp({ withTimezone: true }),
  createdAt: timestamp({ withTimezone: true }),
});

export const orbitMembers = pgTable("orbit_members", {
  threadId: uuid("thread_id"),
  userId: text("user_id"),
  joinedAt: timestamp({ withTimezone: true }),
  lastReadId: bigint({ mode: 'number' }),
});

export const orbitMessages = pgTable("orbit_messages", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  threadId: uuid("thread_id"),
  userId: text("user_id"),
  kind: text("kind"),
  body: text("body"),
  createdAt: timestamp({ withTimezone: true }),
});

export const userAwards = pgTable("user_awards", {
  userId: text("user_id"),
  awardKey: text("award_key"),
  awardedAt: timestamp({ withTimezone: true }),
});

export const matchGifts = pgTable("match_gifts", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  matchId: text("match_id"),
  fromUserId: text("from_user_id"),
  toUserId: text("to_user_id"),
  cloutbucks: bigint({ mode: 'number' }),
  createdAt: timestamp({ withTimezone: true }),
});

export const matchTickets = pgTable("match_tickets", {
  id: uuid("id").primaryKey(),
  matchId: text("match_id"),
  gameTitle: text("game_title"),
  platform: text("platform"),
  player1Id: text("player1_id"),
  player2Id: text("player2_id"),
  wagerCloutbucks: bigint({ mode: 'number' }),
  status: text("status"),
  lockedAt: timestamp({ withTimezone: true }),
  settledAt: timestamp({ withTimezone: true }),
  winnerId: text("winner_id"),
});

export const cloutbucksLedger = pgTable("cloutbucks_ledger", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  userId: text("user_id"),
  kind: text("kind"),
  delta: bigint({ mode: 'number' }),
  matchId: text("match_id"),
  note: text("note"),
  createdAt: timestamp({ withTimezone: true }),
});

export const matchWagerOffers = pgTable("match_wager_offers", {
  matchId: text("match_id").primaryKey(),
  userId: text("user_id"),
  cloutbucks: bigint({ mode: 'number' }),
  createdAt: timestamp({ withTimezone: true }),
});

export const liveRoomMessages = pgTable("live_room_messages", {
  id: bigserial({ mode: 'number' }).primaryKey(),
  roomId: text("room_id"),
  userId: text("user_id"),
  name: text("name"),
  kind: text("kind"),
  body: text("body"),
  toName: text("to_name"),
  amount: bigint({ mode: 'number' }),
  createdAt: timestamp({ withTimezone: true }),
});

// ---- shared types used by the app ----
export type ArenaMode = string
export type ArenaGenre = string
export type ArenaPlatform = string
export type ArenaCompetitionKind = string
export type ArenaMatchStatus = string
export type ArenaSplitKind = string
export type ArenaRankTier = string
export type LedgerAccount = string
export type LedgerTransactionType = string
export type KycStatus = string
export type ProfileRole = string
export type NotificationType = string
export type NotificationPrefs = Record<string, unknown>
export type MatchRow = typeof matches.$inferSelect
