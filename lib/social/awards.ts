import 'server-only'
import { pool } from '@/lib/db'
import { tagOf } from '@/lib/social/names'
import { HttpError } from '@/lib/session'
import { AWARDS, type AwardKey, type EarnedAward } from '@/lib/trophies'

export const CHAMPIONSHIP_KEYS: readonly AwardKey[] = [
  'world_championship_cup',
  'world_championship_ring',
  'world_championship_mvp',
  'rookie_of_the_year',
]

const isChampionshipKey = (key: string): key is AwardKey => (CHAMPIONSHIP_KEYS as readonly string[]).includes(key)

export type ChampionshipHolder = { awardKey: AwardKey; gamertag: string; userId: string | null; awardedAt: string }
export type PlaqueInductee = { userId: string; plaqueKey: AwardKey; gamertag: string; awardedAt: string }

/** Grants any milestone plaque the player's verified win count has reached, then returns everything they hold. */
export async function syncAndListAwards(userId: string, wins: number): Promise<EarnedAward[]> {
  try {
    const auto = AWARDS.filter((a) => a.autoWins !== undefined)
    const due = auto.filter((a) => wins >= a.autoWins!).map((a) => a.key)
    const notDue = auto.filter((a) => wins < a.autoWins!).map((a) => a.key)
    if (notDue.length > 0) {
      await pool.query('delete from user_awards where user_id = $1 and award_key = any($2::text[])', [userId, notDue])
      await pool.query('delete from trophy_plaque_inductees where user_id = $1 and plaque_key = any($2::text[])', [userId, notDue])
    }
    if (due.length > 0) {
      await pool.query(
        `insert into user_awards (user_id, award_key)
         select $1, k from unnest($2::text[]) as k
         on conflict do nothing`,
        [userId, due],
      )
      const gamertag = await tagOf(userId)
      await pool.query(
        `insert into trophy_plaque_inductees (user_id, plaque_key, gamertag)
         select $1, k, $3 from unnest($2::text[]) as k
         on conflict (user_id, plaque_key) do update set gamertag = excluded.gamertag`,
        [userId, due, gamertag],
      )
    }
    const { rows } = await pool.query<{ award_key: AwardKey; awarded_at: Date }>(
      'select award_key, awarded_at from user_awards where user_id = $1 order by awarded_at',
      [userId],
    )
    return rows.map((r) => ({ key: r.award_key, awardedAt: r.awarded_at.toISOString() }))
  } catch (error) {
    console.error('[awards] sync failed', error)
    return []
  }
}

/** Current holder of each championship award, keyed by award. Awards nobody holds yet are absent. */
export async function listChampionshipHolders(): Promise<Partial<Record<AwardKey, ChampionshipHolder>>> {
  try {
    const { rows } = await pool.query<{ award_key: AwardKey; holder_user_id: string | null; holder_gamertag: string; awarded_at: Date }>(
      'select award_key, holder_user_id, holder_gamertag, awarded_at from championship_holders',
    )
    return Object.fromEntries(
      rows.map((r) => [r.award_key, { awardKey: r.award_key, gamertag: r.holder_gamertag, userId: r.holder_user_id, awardedAt: r.awarded_at.toISOString() }]),
    )
  } catch (error) {
    console.error('[awards] holders failed', error)
    return {}
  }
}

/** Championship hardware a given player currently holds, for their profile. */
export async function listHeldChampionships(userId: string): Promise<ChampionshipHolder[]> {
  try {
    const { rows } = await pool.query<{ award_key: AwardKey; holder_user_id: string | null; holder_gamertag: string; awarded_at: Date }>(
      'select award_key, holder_user_id, holder_gamertag, awarded_at from championship_holders where holder_user_id = $1',
      [userId],
    )
    return rows.map((r) => ({ awardKey: r.award_key, gamertag: r.holder_gamertag, userId: r.holder_user_id, awardedAt: r.awarded_at.toISOString() }))
  } catch (error) {
    console.error('[awards] held championships failed', error)
    return []
  }
}

/** Staff sets the current holder of a championship award by gamertag. The holder also gets the award on their profile. */
export async function setChampionshipHolder(awardKey: string, rawGamertag: string): Promise<string> {
  if (!isChampionshipKey(awardKey)) throw new HttpError(400, 'Choose a championship award.')
  const gamertag = rawGamertag.trim().replace(/^@/, '')
  if (gamertag.length < 2 || gamertag.length > 32) throw new HttpError(400, 'Enter the gamertag of the player (2-32 characters).')
  const { rows } = await pool.query<{ user_id: string; username: string }>(
    'select user_id, username from user_profiles where lower(username) = lower($1) limit 1',
    [gamertag],
  )
  const player = rows[0]
  if (!player) throw new HttpError(404, `No player has the gamertag "${gamertag}". Check the spelling.`)
  await pool.query(
    `insert into championship_holders (award_key, holder_user_id, holder_gamertag, awarded_at)
     values ($1, $2, $3, now())
     on conflict (award_key) do update set holder_user_id = excluded.holder_user_id, holder_gamertag = excluded.holder_gamertag, awarded_at = now()`,
    [awardKey, player.user_id, player.username],
  )
  await pool.query(
    `insert into user_awards (user_id, award_key) values ($1, $2) on conflict (user_id, award_key) do nothing`,
    [player.user_id, awardKey],
  )
  return player.username
}

/** Staff removes the current holder of a championship award, so the showcase shows Unclaimed. */
export async function clearChampionshipHolder(awardKey: string): Promise<void> {
  if (!isChampionshipKey(awardKey)) throw new HttpError(400, 'Choose a championship award.')
  await pool.query('delete from championship_holders where award_key = $1', [awardKey])
}

/** Public Hall of Inductees: everyone who has earned a milestone plaque, newest first. */
export async function listPlaqueInductees(limit = 500): Promise<PlaqueInductee[]> {
  try {
    const { rows } = await pool.query<{ user_id: string; plaque_key: AwardKey; gamertag: string; awarded_at: Date }>(
      'select user_id, plaque_key, gamertag, awarded_at from trophy_plaque_inductees order by awarded_at desc limit $1',
      [limit],
    )
    return rows.map((r) => ({ userId: r.user_id, plaqueKey: r.plaque_key, gamertag: r.gamertag, awardedAt: r.awarded_at.toISOString() }))
  } catch (error) {
    console.error('[awards] inductees failed', error)
    return []
  }
}
