import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { assertMember, threadIdFromRoom } from '@/lib/social/orbit'
import { PageHeader } from '@/components/panel'
import { LiveRoom } from '@/components/live/live-room'
import { getMatch } from '@/lib/bracket'
import { getEvent } from '@/lib/events'
import { getLiveUser } from '@/lib/live/session-user'
import { MATCH_ID_PATTERN } from '@/lib/live/types'
import { ExternalLiveView } from '@/components/live/external-live-view'
import { findExternalStream, getArenaTelemetry } from '@/lib/social/live'
import { PLATFORM_LABELS, parseStreamUrl, sourceHref } from '@/lib/stream-embed'

type Props = {
  params: Promise<{ streamId: string }>
}

async function describeMatch(matchId: string) {
  if (matchId.startsWith('solo-')) return { title: 'Live broadcast', eyebrow: 'Go Live' }
  const match = await getMatch(matchId).catch(() => null)
  const title =
    match?.playerAName && match.playerBName ? `${match.playerAName} vs ${match.playerBName}` : `Match ${matchId.toUpperCase()}`
  const event = match ? await getEvent(match.tournamentId).catch(() => null) : null
  const eyebrow = [event?.name, match?.label].filter(Boolean).join(' · ') || 'Live match'
  return { title, eyebrow }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { streamId } = await params
  if (!MATCH_ID_PATTERN.test(streamId)) return { title: 'Live' }
  return { title: `${(await describeMatch(streamId)).title} · Live` }
}

export default async function LivePage({ params }: Props) {
  const { streamId } = await params

  if (!MATCH_ID_PATTERN.test(streamId)) notFound()
  const user = await getLiveUser(await headers())

  const external = await findExternalStream(streamId)
  if (external) {
    const parsed = parseStreamUrl(external.url)
    if ('source' in parsed) {
      const telemetry = await getArenaTelemetry(external.userId)
      return (
        <div className="mx-auto flex max-w-7xl flex-col">
          <PageHeader
            eyebrow={`${PLATFORM_LABELS[parsed.source.platform]} · ${external.gameShare ? 'Game Share' : 'Linked stream'}`}
            title={`${external.broadcaster} is ${external.live ? 'live' : 'offline'}`}
            description="Watch the stream here and chat with the DG community."
          />
          <ExternalLiveView
            streamKey={streamId}
            source={parsed.source}
            href={sourceHref(parsed.source)}
            signedIn={Boolean(user)}
            live={external.live}
            gameShare={external.gameShare}
            hud={{
              tier: telemetry.tier,
              purseCents: telemetry.purseCents,
              matchCount: telemetry.matchCount,
              broadcaster: external.broadcaster,
            }}
          />
        </div>
      )
    }
  }

  const orbitThreadId = threadIdFromRoom(streamId)
  if (orbitThreadId) {
    if (!user) redirect(`/sign-in?next=/live/${streamId}`)
    const member = await assertMember(orbitThreadId, user.id).then(() => true).catch(() => false)
    if (!member) notFound()
  }
  const { title, eyebrow } = orbitThreadId
    ? { title: 'Orbit Live', eyebrow: 'Private · friends only' }
    : await describeMatch(streamId)

  return (
    <div className="mx-auto flex max-w-7xl flex-col">
      <PageHeader
        eyebrow={eyebrow}
        title={title}
        description="Competitors broadcast their screen and webcam peer-to-peer; spectators watch both feeds in real time."
      />
      <LiveRoom
        key={streamId}
        matchId={streamId}
        defaultName={user?.name.slice(0, 32) ?? 'Spectator'}
        signedIn={Boolean(user)}
      />
    </div>
  )
}
