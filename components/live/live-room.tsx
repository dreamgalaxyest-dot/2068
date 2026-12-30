'use client'

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { LogOut } from 'lucide-react'
import { useLiveSession } from '@/hooks/use-live-session'
import { supportsScreenShare } from '@/lib/live/live-session'
import { CosmicBackdrop } from './cosmic-arena'
import { LiveStage } from './live-stage'
import { BroadcastControls } from './broadcast-controls'
import { FeedTile } from './feed-tile'
import { HealthPanel, ViewerCount } from './health-panel'
import { JoinPanel } from './join-panel'
import { LiveChatPanel, ReactionFloats } from './live-chat-panel'
import { ParticipantsList } from './participants-list'

const noopSubscribe = () => () => {}

export function LiveRoom({
  matchId,
  defaultName,
  signedIn,
}: {
  matchId: string
  defaultName: string
  signedIn: boolean
}) {
  const { session, state } = useLiveSession(matchId)
  const canShareScreen = useSyncExternalStore(noopSubscribe, supportsScreenShare, () => false)
  const [playbackMuted, setPlaybackMuted] = useState<Record<string, boolean>>({})
  // Solo Go Live rooms have one broadcaster (the account owner); everyone else is a spectator and joins
  // straight away so they receive the active feed without an extra click.
  const soloRoom = matchId.startsWith('solo-')

  useEffect(() => {
    if (!soloRoom || state.phase !== 'idle') return
    void session.join('spectator', (defaultName || 'Spectator').slice(0, 32))
  }, [soloRoom, state.phase, session, defaultName])

  const nameFor = useCallback(
    (peerId: string) => state.peers.find((p) => p.peerId === peerId)?.displayName ?? 'Peer',
    [state.peers],
  )
  const togglePlayback = useCallback(
    (peerId: string) => setPlaybackMuted((m) => ({ ...m, [peerId]: !m[peerId] })),
    [],
  )

  if (state.phase !== 'joined' || !state.self) {
    return (
      <div className="relative isolate">
        <CosmicBackdrop />
        <JoinPanel
          defaultName={defaultName}
          signInHref={`/sign-in?next=${encodeURIComponent(`/live/${matchId}`)}`}
          signedIn={signedIn}
          joining={state.phase === 'joining'}
          error={state.error}
          onJoin={(role, name) => void session.join(role, name)}
        />
      </div>
    )
  }

  const isCompetitor = state.self.role === 'competitor'
  const competitors = state.peers.filter((p) => p.role === 'competitor')
  const anyLive = state.live || competitors.some((p) => p.streamKind !== 'none')

  if (isCompetitor && state.live) {
    const opponent = competitors.find((p) => p.peerId !== state.self?.peerId)?.displayName
    return <LiveStage session={session} state={state} title="Your match broadcast" backHandle={opponent} matchId={matchId} />
  }

  return (
    <div className="relative isolate grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <CosmicBackdrop className={anyLive ? '' : 'opacity-80'} />
      <div className="relative flex min-w-0 flex-col gap-4">
        <ReactionFloats roomId={matchId} />
        {isCompetitor ? (
          <>
            <FeedTile
              name={`${state.self.displayName} (you)`}
              camera={state.localCamera}
              live={state.live}
              micMuted={state.live && !state.micOn}
              local
              playbackMuted
              emptyLabel={state.goingLive ? 'Starting your camera…' : 'Press Go Live to broadcast your camera.'}
            />
            <BroadcastControls
              state={state}
              onGoLive={() => void session.goLive()}
              onEnd={() => session.endLive()}
              onToggleMic={() => session.toggleMic()}
              onToggleCamera={() => session.toggleCamera()}
              onQuality={(id) => session.setQuality(id)}
              onLeave={() => session.leave()}
              onShareScreen={() => void session.startScreenShare(true)}
              onStopShare={() => session.stopScreenShare()}
              sharingScreen={Boolean(state.localScreen)}
              canShareScreen={canShareScreen}
            />
            {state.notice ? (
              <p role="status" className="rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-sm text-gold">
                {state.notice}
              </p>
            ) : null}
            {competitors.map((p) => (
              <FeedTile
                key={p.peerId}
                name={`Opponent · ${p.displayName}`}
                screen={state.remotes[p.peerId]?.screen}
                camera={state.remotes[p.peerId]?.camera}
                live={p.streamKind !== 'none'}
                micMuted={p.muted}
                health={state.links[p.peerId]?.level}
                playbackMuted={playbackMuted[p.peerId] ?? true}
                onTogglePlayback={() => setPlaybackMuted((m) => ({ ...m, [p.peerId]: !(m[p.peerId] ?? true) }))}
                emptyLabel={`${p.displayName} hasn't gone live yet.`}
                className="max-w-md"
              />
            ))}
          </>
        ) : (
          <>
            <div className="grid gap-4 xl:grid-cols-2">
              {competitors.length === 0 ? (
                <FeedTile
                  name={soloRoom ? 'Live broadcast' : 'Waiting for players'}
                  live={false}
                  playbackMuted
                  emptyLabel={
                    soloRoom
                      ? 'Connecting to the broadcaster… the stream starts automatically when they go live.'
                      : 'No competitors are broadcasting yet.'
                  }
                />
              ) : (
                competitors.map((p) => (
                  <FeedTile
                    key={p.peerId}
                    name={p.displayName}
                    screen={state.remotes[p.peerId]?.screen}
                    camera={state.remotes[p.peerId]?.camera}
                    live={p.streamKind !== 'none'}
                    micMuted={p.muted}
                    health={state.links[p.peerId]?.level}
                    playbackMuted={!!playbackMuted[p.peerId]}
                    onTogglePlayback={() => togglePlayback(p.peerId)}
                    emptyLabel={`${p.displayName} is getting ready to go live…`}
                  />
                ))
              )}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => session.leave()}
                className="flex h-10 items-center gap-2 rounded-lg px-3 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <LogOut className="size-4" aria-hidden="true" />
                Stop watching
              </button>
            </div>
          </>
        )}
      </div>

      <aside className="flex flex-col gap-4" aria-label="Stream status">
        <ViewerCount count={state.viewerCount} />
        <HealthPanel state={state} nameFor={nameFor} />
        <ParticipantsList self={state.self} peers={state.peers} />
        <LiveChatPanel roomId={matchId} signedIn={signedIn} />
      </aside>
    </div>
  )
}
