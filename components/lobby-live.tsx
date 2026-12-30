'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { Check, Radio, Swords, Trophy, UserPlus, X } from 'lucide-react'
import {
  acceptChallengeAction,
  admitPlayersAction,
  joinLobbyAction,
  leaveLobbyAction,
  rejectPlayerAction,
  startLobbyAction,
  submitResultAction,
  updateSetupAction,
  type LobbyActionState,
} from '@/app/actions/lobby'
import { Panel } from '@/components/panel'
import { StreamEmbed } from '@/components/stream-embed'
import { Button } from '@/components/ui/button'
import type { AutoMatch, LobbyFormat } from '@/lib/queue'
import { cn } from '@/lib/utils'

const STATUS_COPY: Record<AutoMatch['status'], string> = {
  matched: 'Set up the match, pick your side and wait for the host to admit everyone.',
  live: 'The match is live. Join the host on their live stream and play.',
  stopped: 'An admin stopped this match.',
  complete: 'This match is complete.',
  cancelled: 'This lobby was cancelled.',
}

const FORMATS: { id: LobbyFormat; label: string }[] = [
  { id: 'team', label: 'Team' },
  { id: '1v1', label: '1v1 Duel' },
  { id: 'koth', label: 'King of the Hill' },
]

const FORMAT_LABEL: Record<LobbyFormat, string> = { team: 'Team', '1v1': '1v1 Duel', koth: 'King of the Hill' }

const fieldClass =
  'h-9 w-full rounded-lg border border-input bg-secondary px-3 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none'

export function LobbyLive({ initial, viewerId }: { initial: AutoMatch; viewerId: string }) {
  const [match, setMatch] = useState<AutoMatch | null>(initial)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')

  const [format, setFormat] = useState<LobbyFormat>(initial.format)
  const [game, setGame] = useState(initial.game)
  const [streamUrl, setStreamUrl] = useState(initial.stream?.url ?? '')

  const [winner, setWinner] = useState<'A' | 'B' | ''>('')
  const [scoreA, setScoreA] = useState('')
  const [scoreB, setScoreB] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    const source = new EventSource(`/api/queue/lobby/${initial.id}/stream`)
    source.addEventListener('match', (event) => setMatch(JSON.parse((event as MessageEvent).data)))
    return () => source.close()
  }, [initial.id])

  const act = (work: () => Promise<LobbyActionState>) => {
    setError('')
    startTransition(async () => {
      const res = await work()
      if (res.error) setError(res.error)
    })
  }

  if (!match) {
    return (
      <Panel title="Match removed">
        <p className="text-sm text-muted-foreground">An admin deleted this lobby.</p>
        <Button className="mt-4" render={<Link href="/matchmaking" />}>Back to matchmaking</Button>
      </Panel>
    )
  }

  const isHost = match.hostId === viewerId
  const me = match.members.find((m) => m.id === viewerId)
  const setupOpen = match.status === 'matched'
  const waiting = match.members.filter((m) => m.state === 'pending')
  const hasPending = waiting.length > 0
  const choosing = match.members.filter((m) => !m.side)
  const sideLimit = match.format === 'team' ? 5 : 1
  const sideAdmitted = (side: 'A' | 'B') => match.members.filter((m) => m.state === 'admitted' && m.side === side).length
  const resultOpen = (match.status === 'live' || match.status === 'complete') && match.resultStatus !== 'verified' && !!me && me.state === 'admitted'
  const hostName = match.members.find((m) => m.id === match.hostId)?.name ?? match.players.find((p) => p.id === match.hostId)?.name ?? 'Host'
  const sideName = (side: 'A' | 'B') => {
    const names = match.members.filter((m) => m.side === side && m.state === 'admitted').map((m) => m.name)
    return names.length ? names.join(' & ') : side === 'B' ? 'Challenger slot' : hostName
  }
  const canAccept = setupOpen && match.open && !isHost && me?.state !== 'admitted'
  const matchTitle = match.game?.trim() ? `${match.game.trim()} · ${FORMAT_LABEL[match.format] ?? match.format}` : `${hostName}'s ${FORMAT_LABEL[match.format] ?? match.format} Open Challenge`

  return (
    <div className="flex flex-col gap-6">
      <Panel title={`${matchTitle} · Not for Fame`}>
        <p role="status" className="text-sm text-muted-foreground">{STATUS_COPY[match.status]}</p>
        <p className="mt-2 text-xs text-accent">
          Not for Fame (bragging rights only): 100% CloutBucks (CB) stakes plus SR and BR points. No cash wagering.
        </p>
        {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
        {canAccept ? (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-cyan-500/30 bg-cyan-500/5 p-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Open challenge from {hostName}</p>
              <p className="text-xs text-muted-foreground">Accept to lock directly into the opponent slot.</p>
            </div>
            <Button disabled={pending} onClick={() => act(() => acceptChallengeAction(match.id))} className="gap-2">
              <UserPlus className="size-4" aria-hidden="true" />
              {pending ? 'Joining…' : 'Accept Challenge · Join Match'}
            </Button>
          </div>
        ) : null}
        {setupOpen && me?.state === 'invited' ? (
          <p className="mt-3 text-sm text-accent">You are paired. Pick a side below so the host can admit you.</p>
        ) : null}
        {setupOpen && me?.state === 'pending' ? (
          <p className="mt-3 text-sm text-muted-foreground">Waiting for the host to admit you. You can switch sides below.</p>
        ) : null}
        {setupOpen && me?.state === 'admitted' && !isHost ? (
          <p className="mt-3 text-sm text-success">You are locked in for this match.</p>
        ) : null}
      </Panel>

      {setupOpen && isHost ? (
        <Panel title="Match setup" description="Pick the game and format, then connect your live stream.">
          <div className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="text-xs font-medium text-muted-foreground">Match type</legend>
              <div className="flex flex-wrap gap-2">
                {FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={format === f.id}
                    onClick={() => setFormat(f.id)}
                    className={cn(
                      'rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground',
                      format === f.id && 'border-primary/50 bg-primary/15 text-foreground',
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="text-xs font-medium text-muted-foreground">Game</span>
              <input value={game} onChange={(e) => setGame(e.target.value)} maxLength={60} placeholder="NBA 2K27" className={fieldClass} />
            </label>
            <p className="rounded-lg bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
              Every match is <strong className="text-foreground">Not for Fame</strong>: bragging rights only with CloutBucks (CB) stakes and SR/BR points. No cash wagering.
            </p>
            <label className="flex flex-col gap-1.5 text-sm">
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Radio className="size-3.5" aria-hidden="true" /> Optional live stream: Twitch or YouTube URL
              </span>
              <input value={streamUrl} onChange={(e) => setStreamUrl(e.target.value)} placeholder="https://www.twitch.tv/yourchannel" className={fieldClass} />
            </label>
            <Button
              disabled={pending}
              onClick={() => act(() => updateSetupAction(match.id, { format, game, streamUrl }))}
              className="self-start"
            >
              {pending ? 'Saving...' : 'Save setup'}
            </Button>
          </div>
        </Panel>
      ) : (
        <Panel title="Match setup">
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            <div><dt className="text-xs text-muted-foreground">Type</dt><dd>{FORMAT_LABEL[match.format] ?? match.format}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Game</dt><dd>{match.game || 'Not chosen yet'}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Hometown</dt><dd>{match.region || 'Anywhere'}</dd></div>
          </dl>
        </Panel>
      )}

      {match.stream ? (
        <Panel title="Live stream" description={`Hosted on ${match.stream.platform === 'twitch' ? 'Twitch' : 'YouTube'}`}>
          <StreamEmbed url={match.stream.url} title="Match live stream" />
        </Panel>
      ) : null}

      <Panel title="Players">
        <div className="grid gap-4 sm:grid-cols-2">
          {(['A', 'B'] as const).map((side) => (
            <div key={side} className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="truncate text-sm font-semibold">{side === 'A' ? `${hostName}'s side` : 'Challenger side'}</h3>
                {setupOpen && me?.state !== 'admitted' && !isHost ? (
                  <Button
                    size="sm"
                    disabled={pending || me?.side === side || sideAdmitted(side) >= sideLimit}
                    onClick={() => act(() => joinLobbyAction(match.id, side))}
                  >
                    {me?.state === 'pending' ? (me.side === side ? 'Selected' : 'Switch') : 'Pick side'}
                  </Button>
                ) : null}
              </div>
              <ul className="flex flex-col gap-2">
                {match.members.filter((m) => m.side === side).map((m) => (
                  <li key={m.id} className="flex items-center gap-2 rounded-lg bg-secondary/50 px-3 py-2 text-sm">
                    <Swords className="size-4 text-primary" aria-hidden="true" />
                    <span className="font-medium">{m.name}</span>
                    {m.id === viewerId ? <span className="text-xs text-muted-foreground">(you)</span> : null}
                    {m.id === match.hostId ? <span className="text-xs text-accent">host</span> : null}
                    {m.state !== 'admitted' ? <span className="text-xs text-muted-foreground">{m.state === 'pending' ? 'waiting' : 'invited'}</span> : null}
                    {isHost && setupOpen && m.state === 'pending' ? (
                      <span className="ml-auto flex gap-1">
                        <Button size="icon-sm" variant="outline" aria-label={`Admit ${m.name}`} disabled={pending} onClick={() => act(() => admitPlayersAction(match.id, m.id))}>
                          <Check className="size-4" />
                        </Button>
                        <Button size="icon-sm" variant="outline" aria-label={`Remove ${m.name}`} disabled={pending} onClick={() => act(() => rejectPlayerAction(match.id, m.id))}>
                          <X className="size-4" />
                        </Button>
                      </span>
                    ) : null}
                  </li>
                ))}
                {match.members.filter((m) => m.side === side).length === 0 ? (
                  <li className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                    {side === 'B' ? 'Open slot — waiting for a challenger' : 'No player yet'}
                  </li>
                ) : null}
              </ul>
            </div>
          ))}
        </div>

        {setupOpen && choosing.length ? (
          <p className="mt-3 text-xs text-muted-foreground">
            {choosing.map((m) => m.name).join(', ')} {choosing.length === 1 ? 'is' : 'are'} choosing a side.
          </p>
        ) : null}

        {setupOpen ? (
          <div className="mt-5 flex flex-wrap gap-2">
            {isHost && hasPending ? (
              <Button disabled={pending} onClick={() => act(() => admitPlayersAction(match.id, 'all'))}>Admit all</Button>
            ) : null}
            {isHost ? (
              <Button variant="outline" disabled={pending} onClick={() => act(() => startLobbyAction(match.id))}>Start match now</Button>
            ) : null}
            {me ? (
              <Button variant="outline" disabled={pending} onClick={() => act(() => leaveLobbyAction(match.id))}>
                {isHost ? 'Cancel lobby' : 'Leave lobby'}
              </Button>
            ) : null}
            <Button variant="ghost" render={<Link href={`/matches/${match.id}`} />}>View match ticket</Button>
          </div>
        ) : null}
      </Panel>

      {resultOpen ? (
        <Panel title="Log the result" description="Once the match ends, report the outcome. An admin will review and finalize it.">
          {match.resultStatus === 'submitted' ? (
            <p role="status" className="text-sm text-muted-foreground">Result submitted. An admin is reviewing it.</p>
          ) : (
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault()
                act(() => submitResultAction(match.id, { winnerSide: winner, scoreA, scoreB, note }))
              }}
            >
              {match.resultStatus === 'rejected' ? <p className="text-sm text-destructive">The last result was rejected. Please resubmit.</p> : null}
              <fieldset className="flex flex-wrap gap-2">
                <legend className="mb-2 text-xs font-medium text-muted-foreground">Winner</legend>
                {(['A', 'B'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={winner === s}
                    onClick={() => setWinner(s)}
                    className={cn('rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground', winner === s && 'border-primary/50 bg-primary/15 text-foreground')}
                  >
                    {sideName(s)}
                  </button>
                ))}
              </fieldset>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">{sideName('A')} score
                  <input inputMode="numeric" value={scoreA} onChange={(e) => setScoreA(e.target.value)} className={fieldClass} />
                </label>
                <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">{sideName('B')} score
                  <input inputMode="numeric" value={scoreB} onChange={(e) => setScoreB(e.target.value)} className={fieldClass} />
                </label>
              </div>
              <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">Notes (optional)
                <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} className="rounded-lg border border-input bg-secondary px-3 py-2 text-sm" />
              </label>
              <Button type="submit" disabled={pending || !winner} className="self-start">
                <Trophy className="size-4" aria-hidden="true" /> Submit result
              </Button>
            </form>
          )}
        </Panel>
      ) : null}

      {match.resultStatus === 'verified' ? (
        <Panel title="Result verified">
          <p className="text-sm text-muted-foreground">{match.winnerSide ? sideName(match.winnerSide) : 'The winner'} won. Points were awarded.</p>
        </Panel>
      ) : null}
    </div>
  )
}
