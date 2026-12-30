import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Award, MessageCircle, Radio } from 'lucide-react'
import { FriendButton } from '@/components/orbit/friend-button'
import { FaceTimeCallButton } from '@/components/facetime/facetime-call-button'
import { LiveBadge, LiveRing } from '@/components/live-badge'
import { Panel } from '@/components/panel'
import { PlayerAvatar } from '@/components/player-avatar'
import { RankBadge } from '@/components/rank-badge'
import { buttonVariants } from '@/components/ui/button'
import { getSessionUser } from '@/lib/session'
import { listHeldChampionships } from '@/lib/social/awards'
import { friendState } from '@/lib/social/friends'
import { getPublicProfile } from '@/lib/social/players'
import { AWARD_BY_KEY } from '@/lib/trophies'
import { cn } from '@/lib/utils'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ username: string }> }

const PLATFORM_LABEL = { psn: 'PlayStation', xbox: 'Xbox', steam: 'PC' } as const
const cb = (cents: number) => (cents / 100).toLocaleString('en-US', { maximumFractionDigits: 0 })
const backed = (cents: number) => `${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CB`

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params
  return { title: `${decodeURIComponent(username)} · Player profile` }
}

export default async function PublicProfilePage({ params }: Props) {
  const { username } = await params
  const profile = await getPublicProfile(decodeURIComponent(username))
  if (!profile) notFound()
  const viewer = await getSessionUser()
  const isSelf = viewer?.id === profile.userId
  const state = viewer && !isSelf ? await friendState(viewer.id, profile.userId) : null
  const held = await listHeldChampionships(profile.userId)
  const awardNames = [...new Set([...held.map((h) => h.awardKey), ...profile.awards.map((a) => a.key)])].map((key) => AWARD_BY_KEY[key].name)

  const stats: [string, string][] = [
    ['Wins', String(profile.wins)],
    ['Losses', String(profile.losses)],
    ['Win rate', `${profile.winPct}%`],
    ['Win streak', String(profile.winStreak)],
    ['SR', profile.sr.toLocaleString('en-US')],
    ['Rank', profile.position ? `#${profile.position}` : 'Unranked'],
    ['CloutBucks won', `${cb(profile.cloutbucksWonCents)} CB`],
    ['Backing received', backed(profile.backingReceivedCents)],
  ]

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <section className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-6 sm:flex-row sm:items-center">
        <LiveRing live={profile.live}>
          <PlayerAvatar avatar={profile.avatar} tag={profile.tag} className="size-24 rounded-2xl text-2xl" />
        </LiveRing>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-heading text-3xl font-semibold text-balance">{profile.tag}</h1>
            <RankBadge tier={profile.tier} />
            {profile.live ? <LiveBadge viewers={profile.viewers} /> : null}
          </div>
          {profile.mainGame ? <p className="text-sm text-muted-foreground">Main game: {profile.mainGame}</p> : null}
          {profile.gamertags.length ? (
            <ul className="flex flex-wrap gap-2 text-xs">
              {profile.gamertags.map((g) => (
                <li key={`${g.platform}-${g.gamertag}`} className="rounded-full border border-white/10 px-2.5 py-1 text-muted-foreground">
                  {PLATFORM_LABEL[g.platform]}: <span className="text-foreground">{g.gamertag}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {profile.liveHref ? (
            <Link href={profile.liveHref} className={cn(buttonVariants(), 'gap-2')}>
              <Radio className="size-4" aria-hidden="true" /> Watch live
            </Link>
          ) : null}
          {state !== null ? <FriendButton userId={profile.userId} initial={state} /> : null}
          {state === 'friends' ? (
            <>
              <FaceTimeCallButton
                friend={{ userId: profile.userId, tag: profile.tag, avatar: profile.avatar }}
                kind="video"
                compact
                className="size-10"
              />
              <FaceTimeCallButton
                friend={{ userId: profile.userId, tag: profile.tag, avatar: profile.avatar }}
                kind="audio"
                compact
                className="size-10"
              />
              <Link href="/orbit" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}>
                <MessageCircle className="size-4" aria-hidden="true" /> Message
              </Link>
            </>
          ) : null}
          {isSelf ? (
            <Link href="/trophy-case" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}>
              <Award className="size-4" aria-hidden="true" /> Trophy Case
            </Link>
          ) : null}
        </div>
      </section>

      <Panel title="Stats">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Awards" description="Earned trophies and plaques.">
        {awardNames.length ? (
          <ul className="flex flex-wrap gap-3">
            {awardNames.map((name) => (
              <li key={name} className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-sm font-medium text-gold">
                {name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No awards yet.</p>
        )}
      </Panel>
    </div>
  )
}
