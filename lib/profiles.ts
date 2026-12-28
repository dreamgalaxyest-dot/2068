import 'server-only'
import { pool } from '@/lib/db'
import { store, type DocumentData } from '@/lib/db/doc-store'
import { ensureProfile } from '@/lib/fintech/profiles'
import { HttpError, type SessionUser } from '@/lib/session'
import { TAG_PATTERN } from '@/lib/tag-pattern'

export type PlayerMode = 'competitor' | 'fan'

export type Profile = {
  userId: string
  mode: PlayerMode
  tag: string
  displayName: string
  region: string
  mainGame: string
  bio: string
  city: string
  state: string
  twitch: string
  youtube: string
  avatar: string
}

export type ProfileInput = Omit<Profile, 'userId' | 'mode'>

export type UsernameCheck = { available: boolean; verified: boolean; reason?: string }

const MAX_BATCH = 200
const TWITCH_HANDLE = /^[A-Za-z0-9_]{3,25}$/
const YOUTUBE_HANDLE = /^@?[A-Za-z0-9_.-]{3,60}$/
const TWITCH_HOSTS = ['twitch.tv', 'www.twitch.tv', 'm.twitch.tv']
const YOUTUBE_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']

const users = () => store().collection('users')
const usernames = () => store().collection('usernames')

function blankProfile(user: SessionUser): Profile {
  return {
    userId: user.id,
    mode: 'fan',
    tag: '',
    displayName: user.name ?? '',
    region: '',
    mainGame: '',
    bio: '',
    city: '',
    state: '',
    twitch: '',
    youtube: '',
    avatar: '',
  }
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

function fromDocument(userId: string, data: DocumentData | undefined, fallbackName = ''): Profile {
  return {
    userId,
    mode: data?.mode === 'competitor' ? 'competitor' : 'fan',
    tag: text(data?.tag),
    displayName: text(data?.displayName) || fallbackName,
    region: text(data?.region),
    mainGame: text(data?.mainGame),
    bio: text(data?.bio),
    city: text(data?.city),
    state: text(data?.state),
    twitch: text(data?.twitch),
    youtube: text(data?.youtube),
    avatar: text(data?.avatar),
  }
}

/**
 * Accepts a bare handle or an https link on one of the expected hosts and returns it in a safe form.
 * Anything else (javascript:, data:, other sites) is rejected instead of stored.
 */
function cleanChannel(raw: string | undefined, opts: { label: string; handle: RegExp; hosts: string[]; max: number }): string {
  const value = (raw ?? '').trim()
  if (!value) return ''
  if (opts.handle.test(value)) return value
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`
  let url: URL
  try {
    url = new URL(candidate)
  } catch {
    throw new HttpError(400, `Enter a ${opts.label} handle or link.`)
  }
  if (url.protocol !== 'https:' || !opts.hosts.includes(url.hostname.toLowerCase()) || url.username || url.password) {
    throw new HttpError(400, `Enter a ${opts.label} handle or a link on ${opts.hosts[0]}.`)
  }
  const clean = url.toString()
  if (clean.length > opts.max) throw new HttpError(400, `That ${opts.label} link is too long.`)
  return clean
}

export function validateProfileInput(raw: Partial<Record<keyof ProfileInput, string>>): ProfileInput {
  const tag = (raw.tag ?? '').trim()
  if (tag && !TAG_PATTERN.test(tag)) {
    throw new HttpError(400, 'Username must be 3-20 letters, numbers or underscores.')
  }
  const clean = (value: string | undefined, max: number) => (value ?? '').trim().slice(0, max)
  return {
    tag,
    displayName: clean(raw.displayName, 60),
    region: clean(raw.region, 60),
    mainGame: clean(raw.mainGame, 60),
    bio: clean(raw.bio, 280),
    city: clean(raw.city, 60),
    state: clean(raw.state, 60),
    twitch: cleanChannel(raw.twitch, { label: 'Twitch', handle: TWITCH_HANDLE, hosts: TWITCH_HOSTS, max: 100 }),
    youtube: cleanChannel(raw.youtube, { label: 'YouTube', handle: YOUTUBE_HANDLE, hosts: YOUTUBE_HOSTS, max: 200 }),
    avatar: cleanAvatar(raw.avatar),
  }
}

/** An avatar is a preset id, a site-relative path, or an https URL. Other schemes are rejected. */
function cleanAvatar(value: string | undefined): string {
  const avatar = (value ?? '').trim()
  if (!avatar) return ''
  if (avatar.length > 500) throw new HttpError(400, 'That avatar link is too long.')
  if (/^[A-Za-z0-9_-]{1,40}$/.test(avatar)) return avatar
  if (avatar.startsWith('/') && !avatar.startsWith('//') && !avatar.includes('\\')) return avatar
  try {
    const url = new URL(avatar)
    if (url.protocol === 'https:' && !url.username && !url.password) return url.toString()
  } catch {
    // fall through to the error below
  }
  throw new HttpError(400, 'Avatar must be a preset, an uploaded image, or an https link.')
}

export async function getOrCreateProfile(user: SessionUser): Promise<Profile> {
  const snap = await users().doc(user.id).get()
  if (!snap.exists) return blankProfile(user)
  return fromDocument(user.id, snap.data(), user.name ?? '')
}

export async function getProfiles(userIds: string[]): Promise<Map<string, Profile>> {
  const result = new Map<string, Profile>()
  const ids = [...new Set(userIds.filter((id) => typeof id === 'string' && id))].slice(0, MAX_BATCH)
  if (!ids.length) return result
  const snaps = await store().getAll(...ids.map((id) => users().doc(id)))
  for (const snap of snaps) {
    if (!snap.exists) continue
    const data = snap.data()
    if (data?.deleted === true) continue
    result.set(snap.ref.id, fromDocument(snap.ref.id, data))
  }
  return result
}

/**
 * Saves the profile and claims the username in one transaction. `usernames/{lowercase tag}` is the unique
 * index: a second claimant waits on the same document lock and then sees it is taken.
 */
export async function saveProfile(user: SessionUser, input: ProfileInput): Promise<void> {
  const nextKey = input.tag.toLowerCase()
  await store().runTransaction(async (tx) => {
    const userRef = users().doc(user.id)
    const snap = await tx.get(userRef)
    const oldKey = text(snap.data()?.tag).toLowerCase()

    if (nextKey) {
      const claimRef = usernames().doc(nextKey)
      const claim = await tx.get(claimRef)
      if (claim.exists && claim.data()?.userId !== user.id) throw new HttpError(409, 'That username is taken.')
      if (!claim.exists) tx.set(claimRef, { userId: user.id, tag: input.tag, claimedAt: new Date() })
    }
    if (oldKey && oldKey !== nextKey) {
      const oldRef = usernames().doc(oldKey)
      const old = await tx.get(oldRef)
      if (old.exists && old.data()?.userId === user.id) tx.delete(oldRef)
    }

    tx.set(userRef, { userId: user.id, ...input, updatedAt: new Date() }, { merge: true })
  })
  await syncProfileDownstream(user, input)
}

/**
 * Keeps the SQL arena tables and the live matchmaking queue in step with a saved profile. City and State
 * become the hometown used by matchmaking, tickets, the HOME TURF banner and the schedule calendar, and a
 * searching player's queue entry is moved to the new hometown at once.
 */
async function syncProfileDownstream(user: SessionUser, input: ProfileInput): Promise<void> {
  const hometown = [input.city, input.state].filter(Boolean).join(', ')
  try {
    await ensureProfile({ id: user.id, name: user.name, email: user.email })
    await pool.query(
      `update user_profiles
          set city = $2, state = $3, hometown = $4, updated_at = now()
        where user_id = $1`,
      [user.id, input.city || null, input.state || null, hometown || null],
    )
    if (input.tag) {
      await pool.query(`update user_profiles set username = $2, updated_at = now() where user_id = $1`, [user.id, input.tag]).catch((error) => {
        console.error('[profiles] username sync skipped', error)
      })
    }
  } catch (error) {
    console.error('[profiles] SQL profile sync failed', error)
  }
  try {
    const queueRef = store().collection('queue').doc(user.id)
    const snap = await queueRef.get()
    if (snap.exists) {
      await queueRef.update({
        region: hometown || 'Hometown not set',
        tag: input.tag || user.name || 'Player',
      })
    }
  } catch (error) {
    console.error('[profiles] queue region sync failed', error)
  }
}

export async function checkUsername(tag: string, userId: string): Promise<UsernameCheck> {
  const value = tag.trim()
  if (!TAG_PATTERN.test(value)) {
    return { available: false, verified: true, reason: 'Use 3-20 letters, numbers or underscores.' }
  }
  const claim = await usernames().doc(value.toLowerCase()).get()
  if (claim.exists && claim.data()?.userId !== userId) {
    return { available: false, verified: true, reason: 'That username is taken.' }
  }
  return { available: true, verified: true }
}

export async function setPlayerMode(user: SessionUser, mode: string): Promise<void> {
  if (mode !== 'competitor' && mode !== 'fan') throw new HttpError(400, 'Choose Competitor or Fan.')
  await users().doc(user.id).set({ userId: user.id, mode, updatedAt: new Date() }, { merge: true })
}
