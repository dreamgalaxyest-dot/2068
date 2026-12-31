'use client'

import { useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import {
  Lock,
  Moon,
  Phone,
  PhoneIncoming,
  PhoneOutgoing,
  RefreshCcw,
  ShieldCheck,
  Video,
} from 'lucide-react'
import { FaceTimeCallButton } from '@/components/facetime/facetime-call-button'
import { PlayerAvatar } from '@/components/player-avatar'
import { Button, buttonVariants } from '@/components/ui/button'
import type {
  BlockedPlayer,
  FriendCallHistoryItem,
  FriendCallOutcome,
  FriendCallSettings,
} from '@/lib/social/facetime-rules'
import { cn } from '@/lib/utils'

type FriendCardLite = { userId: string; tag: string; avatar: string; live: boolean }
type FriendListsLite = { friends: FriendCardLite[]; incoming: FriendCardLite[]; outgoing: FriendCardLite[] }

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'Request failed')
  return json
}

async function send(url: string, method: string, body: Record<string, unknown>) {
  const res = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Request failed')
  return json
}

const OUTCOME_LABEL: Record<FriendCallOutcome, string> = {
  missed: 'Missed',
  declined: 'Declined',
  cancelled: 'Cancelled',
  no_answer: 'No answer',
  ended: 'Ended',
  failed: 'Failed',
}

function formatWhen(iso: string) {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return ''
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function formatDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds))
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  description: string
  disabled?: boolean
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-white/5 bg-white/[0.03] p-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-40',
          checked ? 'bg-accent' : 'bg-white/15',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'absolute top-0.5 size-5 rounded-full bg-white shadow transition-all',
            checked ? 'left-[1.375rem]' : 'left-0.5',
          )}
        />
      </button>
    </div>
  )
}

function HistoryRow({ item }: { item: FriendCallHistoryItem }) {
  const missed = item.outcome === 'missed'
  const Icon = item.direction === 'incoming' ? PhoneIncoming : PhoneOutgoing
  return (
    <li className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-2.5">
      <span
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-xl',
          missed ? 'bg-red-500/15 text-red-300' : 'bg-accent/10 text-accent',
        )}
      >
        <Icon className="size-4" aria-hidden />
      </span>
      <PlayerAvatar avatar={item.peer.avatar} tag={item.peer.tag} className="size-9 rounded-full text-xs" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{item.peer.tag}</p>
        <p className={cn('truncate text-xs', missed ? 'text-red-300' : 'text-muted-foreground')}>
          {item.direction === 'outgoing' ? 'Outgoing' : 'Incoming'} · {OUTCOME_LABEL[item.outcome]}
          {item.durationSeconds > 0 ? ` · ${formatDuration(item.durationSeconds)}` : ''} · {formatWhen(item.at)}
          {' · '}
          {item.kind === 'video' ? 'Video' : 'Voice'}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <FaceTimeCallButton friend={item.peer} kind="video" compact className="size-9 border-white/10 bg-transparent p-0" />
        <FaceTimeCallButton friend={item.peer} kind="audio" compact className="size-9 border-white/10 bg-transparent p-0" />
      </div>
    </li>
  )
}

export function FaceTimeHome({ viewer }: { viewer: { userId: string; tag: string; avatar: string } }) {
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const { data: friendsData, error: friendsError, mutate: mutateFriends } = useSWR<FriendListsLite>('/api/friends', fetcher, {
    refreshInterval: 8000,
  })
  const { data: historyData, error: historyError, mutate: mutateHistory } = useSWR<{ history: FriendCallHistoryItem[] }>(
    '/api/facetime/calls',
    fetcher,
    { refreshInterval: 6000 },
  )
  const { data: settingsData, error: settingsError, mutate: mutateSettings } = useSWR<{ settings: FriendCallSettings }>(
    '/api/facetime/settings',
    fetcher,
  )
  const { data: blocksData, error: blocksError, mutate: mutateBlocks } = useSWR<{ blocked: BlockedPlayer[] }>('/api/facetime/blocks', fetcher)

  const friends = friendsData?.friends ?? []
  const history = historyData?.history ?? []
  const settings = settingsData?.settings
  const blocked = blocksData?.blocked ?? []

  async function updateSettings(patch: Partial<FriendCallSettings>) {
    if (!settingsData?.settings) return
    setNote('')
    setSaving(true)
    const next = { ...settingsData.settings, ...patch }
    try {
      await mutateSettings({ settings: next }, { revalidate: false })
      const saved = await send('/api/facetime/settings', 'PUT', patch)
      await mutateSettings(saved, { revalidate: false })
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not save your call settings.')
      await mutateSettings()
    } finally {
      setSaving(false)
    }
  }

  async function block(user: { userId: string; tag: string }) {
    setNote('')
    try {
      await send('/api/facetime/blocks', 'POST', { action: 'block', userId: user.userId })
      await mutateBlocks()
      setNote(`${user.tag} is blocked. They can no longer FaceTime you.`)
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not block that player.')
    }
  }

  async function unblock(userId: string) {
    setNote('')
    try {
      await send('/api/facetime/blocks', 'POST', { action: 'unblock', userId })
      await mutateBlocks()
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not unblock that player.')
    }
  }

  async function refresh() {
    await Promise.all([mutateFriends(), mutateHistory(), mutateSettings(), mutateBlocks()])
  }

  return (
    <div className="flex flex-col gap-6">
      <section
        className="relative overflow-hidden rounded-3xl border border-white/10 p-6 sm:p-8"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 15% 20%, rgba(79,70,229,0.4), transparent 55%), radial-gradient(ellipse at 90% 90%, rgba(34,211,238,0.25), transparent 55%)',
        }}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-bold tracking-[0.18em] text-indigo-100 uppercase">
              <Video className="size-3" aria-hidden />
              DGE Friend FaceTime
            </p>
            <h1 className="mt-3 font-heading text-3xl font-semibold tracking-tight text-white sm:text-4xl">FaceTime your friends</h1>
            <p className="mt-2 max-w-2xl text-sm text-white/75">
              One-to-one video and voice calls for accepted friends. Chat, hang out or talk gaming. Calls never start a match, never
              change your rank and never touch matchmaking.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/70">
            <Lock className="size-3.5 text-emerald-300" aria-hidden />
            Encrypted media · No recording
          </div>
        </div>
      </section>

      {note ? (
        <p role="status" className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-foreground">
          {note}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-6">
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-heading text-lg font-semibold">Friends</h2>
                <p className="text-xs text-muted-foreground">Tap a button to start a real video or voice call.</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => void refresh()} className="gap-1.5">
                <RefreshCcw className="size-3.5" aria-hidden />
                Refresh
              </Button>
            </div>
            {friendsError && friends.length === 0 ? (
              <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
                Could not load your friends right now. Tap Refresh to try again.
              </p>
            ) : friends.length === 0 ? (
              <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                <p>No accepted friends yet. Add friends first, then call them here or from their profile.</p>
                <Link href="/orbit" className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
                  Open The Orbit
                </Link>
              </div>
            ) : (
              <ul className="flex flex-col gap-2">
                {friends.map((friend) => (
                  <li key={friend.userId} className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] p-2.5">
                    <span className="relative shrink-0">
                      <PlayerAvatar avatar={friend.avatar} tag={friend.tag} className="size-10 rounded-full text-sm" />
                      {friend.live ? (
                        <span className="absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-card bg-red-500" title="Live now" />
                      ) : null}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{friend.tag}</p>
                      <p className="text-xs text-muted-foreground">{friend.live ? 'Live now' : 'Friend'}</p>
                    </div>
                    <FaceTimeCallButton friend={friend} kind="video" label="Video" className="h-9 gap-1.5 px-2.5 text-xs" />
                    <FaceTimeCallButton friend={friend} kind="audio" compact className="size-9 border-white/10 bg-transparent p-0" />
                    <button
                      type="button"
                      onClick={() => void block(friend)}
                      className="inline rounded-lg px-2 py-1 text-xs text-muted-foreground hover:bg-red-500/10 hover:text-red-300"
                      aria-label={`Block ${friend.tag}`}
                    >
                      Block
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="mb-3">
              <h2 className="font-heading text-lg font-semibold">Recent calls</h2>
              <p className="text-xs text-muted-foreground">Your private FaceTime history. Only you can see it.</p>
            </div>
            {historyError && history.length === 0 ? (
              <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
                Could not load your call history right now. Tap Refresh to try again.
              </p>
            ) : history.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                No calls yet. Start one from a friend on this page, from their profile or from your Orbit chat.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {history.map((item) => (
                  <HistoryRow key={item.id} item={item} />
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-6">
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <Moon className="size-4 text-indigo-300" aria-hidden />
              <h2 className="font-heading text-lg font-semibold">Call preferences</h2>
            </div>
            {settingsError || !settings ? (
              <p role="alert" className="mb-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {settingsError
                  ? 'Call preferences could not load. Tap Refresh to try again.'
                  : 'Loading your call preferences…'}
              </p>
            ) : null}
            <div className="flex flex-col gap-2">
              <Toggle
                checked={settings?.dnd ?? false}
                onChange={(next) => void updateSettings({ dnd: next })}
                label="Do Not Disturb"
                description="Friends cannot ring you while this is on."
                disabled={!settings || saving}
              />
              <Toggle
                checked={settings?.allowVideo ?? true}
                onChange={(next) => void updateSettings({ allowVideo: next })}
                label="Accept video calls"
                description="Allow friends to start video FaceTime calls with you."
                disabled={!settings || saving}
              />
              <Toggle
                checked={settings?.allowAudio ?? true}
                onChange={(next) => void updateSettings({ allowAudio: next })}
                label="Accept voice calls"
                description="Allow friends to start voice-only FaceTime calls with you."
                disabled={!settings || saving}
              />
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground">
              Calls are one-to-one and live only in this browser tab. DGE never records or stores call audio or video.
            </p>
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <ShieldCheck className="size-4 text-emerald-300" aria-hidden />
              <h2 className="font-heading text-lg font-semibold">Blocked players</h2>
            </div>
            {blocksError && blocked.length === 0 ? (
              <p role="alert" className="text-sm text-red-200">Could not load your blocked list right now. Tap Refresh to try again.</p>
            ) : blocked.length === 0 ? (
              <p className="text-sm text-muted-foreground">You have not blocked anyone. Blocked players cannot call you or receive your calls.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {blocked.map((player) => (
                  <li key={player.userId} className="flex items-center gap-2.5 rounded-xl border border-white/5 bg-white/[0.02] p-2">
                    <PlayerAvatar avatar={player.avatar} tag={player.tag} className="size-8 rounded-full text-xs" />
                    <span className="min-w-0 flex-1 truncate text-sm">{player.tag}</span>
                    <Button size="sm" variant="outline" onClick={() => void unblock(player.userId)}>
                      Unblock
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground sm:p-5">
            <p className="flex items-center gap-2 font-medium text-foreground">
              <Phone className="size-4 text-accent" aria-hidden />
              Call from anywhere
            </p>
            <p className="mt-2">
              While you browse other DGE pages, an active call shrinks to a small window. Incoming calls ring on every page while you
              are signed in.
            </p>
            <p className="mt-2">
              You are signed in as <span className="font-medium text-foreground">{viewer.tag}</span>.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
