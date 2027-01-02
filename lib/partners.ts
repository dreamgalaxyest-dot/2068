import 'server-only'
import { pool } from '@/lib/db'
import { createNotifications } from '@/lib/notifications'
import { HttpError, type SessionUser } from '@/lib/session'
import {
  CHECKOUT_LOCK_TEXT,
  MONTHLY_ROSTER_SEATS,
  PARTNER_STATUS_LABEL,
  type PartnerApplication,
  type PartnerPlatform,
  type PartnerStatus,
} from '@/lib/partner-catalog'

export { CHECKOUT_LOCK_TEXT, MONTHLY_ROSTER_SEATS, PARTNER_STATUS_LABEL }
export type { PartnerApplication, PartnerPlatform, PartnerStatus }

const STATUSES: readonly PartnerStatus[] = ['UNDER_REVIEW', 'INTERVIEW_APPROVED', 'PAYMENT_UNLOCKED', 'ACTIVE', 'REJECTED']
const PLATFORMS: readonly PartnerPlatform[] = ['twitch', 'kick']

type Row = {
  user_id: string
  handle: string
  email: string
  platform: string
  channel_url: string
  avg_viewers: number
  followers: number
  weekly_hours: number
  screenshot_url: string
  primary_games: string
  pitch: string
  status: string
  interview_at: Date | null
  interview_method: string | null
  discord_handle: string | null
  admin_note: string | null
  agreement_accepted_at: Date | null
  created_at: Date
  updated_at: Date
}

function fromRow(r: Row): PartnerApplication {
  return {
    userId: r.user_id,
    handle: r.handle,
    email: r.email,
    platform: r.platform === 'kick' ? 'kick' : 'twitch',
    channelUrl: r.channel_url,
    avgViewers: Number(r.avg_viewers),
    followers: Number(r.followers),
    weeklyHours: Number(r.weekly_hours),
    screenshotUrl: r.screenshot_url,
    primaryGames: r.primary_games,
    pitch: r.pitch,
    status: (STATUSES.find((s) => s === r.status) ?? 'UNDER_REVIEW') as PartnerStatus,
    interviewAt: r.interview_at ? r.interview_at.toISOString() : null,
    interviewMethod: r.interview_method,
    discordHandle: r.discord_handle,
    adminNote: r.admin_note,
    agreementAcceptedAt: r.agreement_accepted_at ? r.agreement_accepted_at.toISOString() : null,
    createdAt: r.created_at.toISOString(),
    updatedAt: r.updated_at.toISOString(),
  }
}

export async function getApplication(userId: string): Promise<PartnerApplication | null> {
  try {
    const { rows } = await pool.query<Row>('select * from partner_applications where user_id = $1', [userId])
    return rows[0] ? fromRow(rows[0]) : null
  } catch (error) {
    console.error('[partners] load failed', error)
    return null
  }
}

export async function listApplications(): Promise<PartnerApplication[]> {
  try {
    const { rows } = await pool.query<Row>('select * from partner_applications order by created_at desc limit 200')
    return rows.map(fromRow)
  } catch (error) {
    console.error('[partners] list failed', error)
    return []
  }
}

/** Active monthly seats, capped by the roster size. */
export async function activeSeatCount(): Promise<number> {
  try {
    const { rows } = await pool.query<{ count: string }>(
      "select count(*)::text as count from partner_applications where status = 'ACTIVE'",
    )
    return Number(rows[0]?.count ?? 0)
  } catch {
    return 0
  }
}

const text = (value: unknown, max: number, label: string): string => {
  const out = typeof value === 'string' ? value.trim() : ''
  if (!out) throw new HttpError(400, `${label} is required.`)
  if (out.length > max) throw new HttpError(400, `${label} is too long.`)
  return out
}

const count = (value: unknown, label: string, max: number): number => {
  const n = Math.floor(Number(typeof value === 'string' ? value.replace(/[,\s]/g, '') : value))
  if (!Number.isFinite(n) || n < 0 || n > max) throw new HttpError(400, `Enter a valid ${label}.`)
  return n
}

const httpUrl = (value: unknown, label: string): string => {
  const raw = text(value, 500, label)
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('bad')
    return url.toString()
  } catch {
    throw new HttpError(400, `${label} must be a full link starting with https://`)
  }
}

export async function submitApplication(
  user: SessionUser,
  raw: Record<string, unknown>,
): Promise<PartnerApplication> {
  if (!pool) throw new HttpError(503, 'The database is not configured yet.')
  const handle = text(raw.handle, 64, 'DGE handle')
  const email = text(raw.email, 254, 'Email')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address.')
  const platform = String(raw.platform ?? '').toLowerCase() as PartnerPlatform
  if (!PLATFORMS.includes(platform)) throw new HttpError(400, 'Choose Twitch or Kick.')
  const channelUrl = httpUrl(raw.channelUrl, 'Channel URL')
  const avgViewers = count(raw.avgViewers, '30-day average viewers', 10_000_000)
  const followers = count(raw.followers, 'follower count', 1_000_000_000)
  const weeklyHours = count(raw.weeklyHours, 'weekly hours', 168)
  const screenshotUrl = httpUrl(raw.screenshotUrl, 'Analytics screenshot link')
  const primaryGames = text(raw.primaryGames, 200, 'Primary games')
  const pitch = text(raw.pitch, 2000, 'Pitch')

  const existing = await getApplication(user.id)
  if (existing && (existing.status === 'PAYMENT_UNLOCKED' || existing.status === 'ACTIVE')) {
    throw new HttpError(409, 'Your application is already approved. Go to Step 3 to activate your seat.')
  }

  const { rows } = await pool.query<Row>(
    `insert into partner_applications
       (user_id, handle, email, platform, channel_url, avg_viewers, followers, weekly_hours, screenshot_url, primary_games, pitch, status, updated_at)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'UNDER_REVIEW',now())
     on conflict (user_id) do update set
       handle = excluded.handle, email = excluded.email, platform = excluded.platform, channel_url = excluded.channel_url,
       avg_viewers = excluded.avg_viewers, followers = excluded.followers, weekly_hours = excluded.weekly_hours,
       screenshot_url = excluded.screenshot_url, primary_games = excluded.primary_games, pitch = excluded.pitch,
       status = 'UNDER_REVIEW', interview_at = null, interview_method = null, discord_handle = null,
       admin_note = null, updated_at = now()
     returning *`,
    [user.id, handle, email, platform, channelUrl, avgViewers, followers, weeklyHours, screenshotUrl, primaryGames, pitch],
  )
  return fromRow(rows[0])
}

/** Applicant saves their live interview schedule once admin approves the paperwork. */
export async function scheduleInterview(
  user: SessionUser,
  raw: { interviewAt?: unknown; method?: unknown; discordHandle?: unknown },
): Promise<PartnerApplication> {
  const app = await getApplication(user.id)
  if (!app) throw new HttpError(404, 'Submit your application first.')
  if (app.status !== 'INTERVIEW_APPROVED') throw new HttpError(403, 'The interview scheduler unlocks after admin paperwork approval.')
  const when = new Date(String(raw.interviewAt ?? ''))
  if (Number.isNaN(when.getTime())) throw new HttpError(400, 'Choose an interview date and time.')
  const method = String(raw.method ?? '') === 'discord' ? 'discord' : 'orbit'
  const discord = typeof raw.discordHandle === 'string' ? raw.discordHandle.trim().slice(0, 80) : ''
  if (method === 'discord' && !discord) throw new HttpError(400, 'Enter your Discord handle for the interview.')
  const { rows } = await pool.query<Row>(
    `update partner_applications set interview_at = $2, interview_method = $3, discord_handle = $4, updated_at = now()
     where user_id = $1 returning *`,
    [user.id, when, method, discord || null],
  )
  return fromRow(rows[0])
}

/** Step 3 gate: the 1099 Independent Contractor & 30-Day Seat Re-Qualification Agreement checkbox. */
export async function acceptPartnerAgreement(user: SessionUser): Promise<void> {
  const app = await getApplication(user.id)
  if (!app) throw new HttpError(404, 'Submit your application first.')
  if (app.status !== 'PAYMENT_UNLOCKED' && app.status !== 'ACTIVE') {
    throw new HttpError(403, CHECKOUT_LOCK_TEXT)
  }
  await pool.query('update partner_applications set agreement_accepted_at = now(), updated_at = now() where user_id = $1', [user.id])
}

/** Admin review actions: Approve for interview -> Mark interview passed & unlock checkout -> Activate seat, or Reject. */
export async function reviewApplication(
  actor: SessionUser,
  userId: string,
  action: 'approve_interview' | 'pass_interview' | 'activate' | 'reject',
  note?: unknown,
): Promise<PartnerApplication> {
  const app = await getApplication(userId)
  if (!app) throw new HttpError(404, 'Application not found.')
  const adminNote = typeof note === 'string' ? note.trim().slice(0, 500) : app.adminNote

  const nextStatus: PartnerStatus =
    action === 'approve_interview'
      ? 'INTERVIEW_APPROVED'
      : action === 'pass_interview'
        ? 'PAYMENT_UNLOCKED'
        : action === 'activate'
          ? 'ACTIVE'
          : 'REJECTED'

  if (action === 'approve_interview' && app.status !== 'UNDER_REVIEW') {
    throw new HttpError(409, 'Only an application under review can be approved for interview.')
  }
  if (action === 'pass_interview' && app.status !== 'INTERVIEW_APPROVED') {
    throw new HttpError(409, 'Approve the paperwork for interview first.')
  }
  if (action === 'activate' && app.status !== 'PAYMENT_UNLOCKED') {
    throw new HttpError(409, 'Unlock Step 3 checkout first.')
  }
  if (action === 'activate') {
    const seats = await activeSeatCount()
    if (seats >= MONTHLY_ROSTER_SEATS) {
      throw new HttpError(409, `All ${MONTHLY_ROSTER_SEATS} monthly partner seats are active.`)
    }
  }

  const { rows } = await pool.query<Row>(
    'update partner_applications set status = $2, admin_note = $3, updated_at = now() where user_id = $1 returning *',
    [userId, nextStatus, adminNote],
  )

  const messages: Record<typeof action, string> = {
    approve_interview: 'Paperwork approved. Your live interview scheduler is now unlocked in Step 2.',
    pass_interview: 'Interview passed. Step 3 partner checkout is now unlocked.',
    activate: 'Your DGE Partner seat is active.',
    reject: 'Your partner application was not approved this cycle.',
  }
  await createNotifications([
    {
      userId,
      type: 'system',
      title: 'Partner Program update',
      message: messages[action],
      link: nextStatus === 'PAYMENT_UNLOCKED' || nextStatus === 'ACTIVE' ? '/partners/activate' : '/partners/review',
    },
  ]).catch(() => undefined)

  return fromRow(rows[0])
}
