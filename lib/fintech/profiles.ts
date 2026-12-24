import { randomBytes } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { userProfiles, wallets } from '@/lib/db/schema'
import { isUniqueViolation, type Db, type Tx } from '@/lib/fintech/db'
import { FintechError } from '@/lib/fintech/errors'

export type ArenaProfile = typeof userProfiles.$inferSelect
export type ArenaWallet = typeof wallets.$inferSelect
export type ArenaUser = { id: string; name: string; email?: string }

const USERNAME = /^[A-Za-z0-9_]{3,20}$/
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/
const HANDLE = /^[A-Za-z0-9 _.#-]{2,32}$/

function candidateUsername(name: string): string {
  const base = name.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 14) || 'player'
  return `${base.padEnd(3, '0')}_${randomBytes(2).toString('hex')}`
}

/** Lazily creates the profile and wallet every arena feature depends on. Safe to call on every request. */
export async function ensureProfile(
  user: ArenaUser,
  database: Db | Tx = db,
): Promise<{ profile: ArenaProfile; wallet: ArenaWallet }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const existing = await loadProfile(user.id, database)
    if (existing) return existing
    try {
      await database.insert(userProfiles).values({ userId: user.id, username: candidateUsername(user.name) }).onConflictDoNothing()
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
      continue
    }
    await database.insert(wallets).values({ userId: user.id }).onConflictDoNothing()
    const created = await loadProfile(user.id, database)
    if (created) return created
  }
  throw new FintechError(500, 'Could not create a profile.', 'profile_create_failed')
}

async function loadProfile(userId: string, database: Db | Tx) {
  const [profile] = await database.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1)
  if (!profile) return null
  await database.insert(wallets).values({ userId }).onConflictDoNothing()
  const [wallet] = await database.select().from(wallets).where(eq(wallets.userId, userId)).limit(1)
  return wallet ? { profile, wallet } : null
}

export type ProfilePatch = {
  role?: unknown
  username?: unknown
  city?: unknown
  state?: unknown
  avatarUrl?: unknown
  paypalPayoutEmail?: unknown
  psnId?: unknown
  xboxGamertag?: unknown
  steamId?: unknown
}

const optionalText = (value: unknown, max: number): string | null => {
  if (value === null || value === '') return null
  if (typeof value !== 'string') throw new FintechError(400, 'Invalid value.', 'invalid_input')
  const trimmed = value.trim()
  if (trimmed.length > max) throw new FintechError(400, 'Value is too long.', 'invalid_input')
  return trimmed || null
}

/** Avatars may be static images or animated GIF/WebP, served from our own origin or over https. */
function avatarUrl(value: unknown): string | null {
  const url = optionalText(value, 500)
  if (!url) return null
  if (url.startsWith('/') && !url.startsWith('//')) return url
  try {
    if (new URL(url).protocol === 'https:') return url
  } catch {
    // falls through to the error below
  }
  throw new FintechError(400, 'Avatar must be an https image URL.', 'invalid_input')
}

/** Updates only the fields the caller may change. KYC, ratings, tier and creator status are never client-writable. */
export async function updateProfile(user: ArenaUser, patch: ProfilePatch, database: Db = db): Promise<ArenaProfile> {
  await ensureProfile(user, database)
  const set: Partial<typeof userProfiles.$inferInsert> = { updatedAt: new Date() }

  if (patch.role !== undefined) {
    if (patch.role !== 'competitor' && patch.role !== 'fan') throw new FintechError(400, 'Role must be competitor or fan.', 'invalid_input')
    set.role = patch.role
  }
  if (patch.username !== undefined) {
    if (typeof patch.username !== 'string' || !USERNAME.test(patch.username)) {
      throw new FintechError(400, 'Username must be 3-20 letters, numbers or underscores.', 'invalid_input')
    }
    set.username = patch.username
  }
  if (patch.city !== undefined) set.city = optionalText(patch.city, 80)
  if (patch.state !== undefined) set.state = optionalText(patch.state, 40)
  if (patch.avatarUrl !== undefined) set.avatarUrl = avatarUrl(patch.avatarUrl)
  if (patch.paypalPayoutEmail !== undefined) {
    const email = optionalText(patch.paypalPayoutEmail, 254)?.toLowerCase() ?? null
    if (email && !EMAIL.test(email)) throw new FintechError(400, 'Enter the email address of your PayPal account.', 'invalid_input')
    set.paypalPayoutEmail = email
  }
  for (const [key, column] of [
    ['psnId', 'psnId'],
    ['xboxGamertag', 'xboxGamertag'],
    ['steamId', 'steamId'],
  ] as const) {
    const value = patch[key]
    if (value === undefined) continue
    const text = optionalText(value, 32)
    if (text && !HANDLE.test(text)) throw new FintechError(400, `Invalid ${key}.`, 'invalid_input')
    set[column] = text
  }

  try {
    const [row] = await database.update(userProfiles).set(set).where(eq(userProfiles.userId, user.id)).returning()
    return row
  } catch (error) {
    if (isUniqueViolation(error)) throw new FintechError(409, 'That username is taken.', 'username_taken')
    throw error
  }
}

export async function usernameAvailable(username: string, database: Db = db): Promise<boolean> {
  if (!USERNAME.test(username)) return false
  const rows = await database
    .select({ userId: userProfiles.userId })
    .from(userProfiles)
    .where(sql`lower(${userProfiles.username}) = ${username.toLowerCase()}`)
    .limit(1)
  return rows.length === 0
}
