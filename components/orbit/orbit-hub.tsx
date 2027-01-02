'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR, { mutate as globalMutate } from 'swr'
import {
  Check,
  MessageCircle,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Plus,
  Radio,
  Send,
  Swords,
  Trash2,
  UserPlus,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { LiveBadge } from '@/components/live-badge'
import { OrbitCallPanel } from '@/components/orbit/orbit-call-panel'
import { FaceTimeCallButton } from '@/components/facetime/facetime-call-button'
import { FaceTimeHome } from '@/components/facetime/facetime-home'
import { useDeepSpaceRingtone } from '@/components/orbit/use-deep-space-ringtone'
import { PlayerAvatar } from '@/components/player-avatar'
import { Button } from '@/components/ui/button'
import type { FriendCard, FriendLists } from '@/lib/social/friends'
import type { OrbitCall, OrbitMessage, OrbitThread } from '@/lib/social/orbit'
import { cn } from '@/lib/utils'

const fetcher = async (url: string) => {
  const res = await fetch(url, { cache: 'no-store' })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'Request failed')
  return json
}

async function send(url: string, body: Record<string, unknown>) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Request failed')
  return json
}

type Tab = 'chats' | 'friends' | 'calls'

const TAB_LABEL: Record<Tab, string> = { chats: 'Chats', friends: 'Friends', calls: 'FaceTime' }
const CALLS_KEY = '/api/orbit/calls'
const THREADS_KEY = '/api/orbit'
const FRIENDS_KEY = '/api/friends'

export function OrbitHub({
  viewerId,
  viewerTag,
  viewerAvatar = '',
  initialThreadId,
  initialTab,
}: {
  viewerId: string
  viewerTag?: string
  viewerAvatar?: string
  initialThreadId?: string
  initialTab?: Tab
}) {
  const router = useRouter()
  const [tab, setTab] = useState<Tab>(initialTab ?? (initialThreadId ? 'chats' : 'friends'))
  const [activeId, setActiveId] = useState<string | null>(initialThreadId ?? null)
  const [error, setError] = useState('')
  const [dismissed, setDismissed] = useState<string[]>([])

  const { data: lists } = useSWR<FriendLists>(FRIENDS_KEY, fetcher, { refreshInterval: 8000 })
  const { data: threadData } = useSWR<{ threads: OrbitThread[] }>(THREADS_KEY, fetcher, { refreshInterval: 4000 })
  const { data: callData } = useSWR<{ calls: OrbitCall[] }>(CALLS_KEY, fetcher, { refreshInterval: 2000 })
  const threads = useMemo(() => threadData?.threads ?? [], [threadData])
  const calls = callData?.calls ?? []
  const active = threads.find((t) => t.id === activeId) ?? null

  // Orbit presence heartbeat: keeps my online dot lit in chats, groups and the friends list.
  useEffect(() => {
    const beat = () => {
      if (document.visibilityState === 'visible') void send('/api/orbit/presence', {}).catch(() => undefined)
    }
    beat()
    const timer = window.setInterval(beat, 12_000)
    document.addEventListener('visibilitychange', beat)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', beat)
    }
  }, [])

  // Friends online status (green dot) refreshed alongside the heartbeat.
  const friendIds = useMemo(
    () => [...new Set([...(lists?.friends ?? []), ...(lists?.incoming ?? []), ...(lists?.outgoing ?? [])].map((f) => f.userId))],
    [lists],
  )
  const friendIdsKey = friendIds.join(',')
  const { data: presenceData } = useSWR<{ online: string[] }>(
    friendIdsKey ? `/api/orbit/presence?ids=${encodeURIComponent(friendIdsKey)}` : null,
    fetcher,
    { refreshInterval: 15_000 },
  )
  const onlineFriends = useMemo(() => new Set(presenceData?.online ?? []), [presenceData])

  // Orbit Live lifecycle: heartbeat while I host a session, and end it if the tab closes.
  const hostedIds = useMemo(
    () => threads.filter((t) => t.liveActive && t.liveHostId === viewerId).map((t) => t.id),
    [threads, viewerId],
  )
  const hostedKey = hostedIds.join(',')
  useEffect(() => {
    if (!hostedKey) return
    const ids = hostedKey.split(',')
    const beat = () => {
      if (document.visibilityState !== 'visible') return
      ids.forEach((id) => void send(`/api/orbit/${id}`, { action: 'live-heartbeat' }).catch(() => undefined))
    }
    beat()
    const timer = window.setInterval(beat, 8000)
    const onPageHide = () => {
      ids.forEach((id) =>
        void fetch(`/api/orbit/${id}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ action: 'live-end' }),
          keepalive: true,
        }).catch(() => undefined),
      )
    }
    window.addEventListener('pagehide', onPageHide)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('pagehide', onPageHide)
    }
  }, [hostedKey])

  async function refreshAll() {
    await Promise.all([globalMutate(FRIENDS_KEY), globalMutate(THREADS_KEY), globalMutate(CALLS_KEY)])
  }

  async function run(task: () => Promise<unknown>) {
    setError('')
    try {
      await task()
      await refreshAll()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    }
  }

  async function openChat(friendId: string) {
    await run(async () => {
      const { threadId } = await send(THREADS_KEY, { friendId })
      setActiveId(threadId)
      setTab('chats')
    })
  }

  function selectThread(id: string) {
    setActiveId(id)
    setTab('chats')
  }

  async function endOrbitLive(threadId: string) {
    await run(() => send(`/api/orbit/${threadId}`, { action: 'live-end' }))
  }

  // Incoming ring: any ringing call in my threads where I have not answered yet.
  const incoming = calls.find((c) => {
    if (c.status === 'ended' || dismissed.includes(c.id)) return false
    const mine = c.participants.find((p) => p.userId === viewerId)
    return Boolean(mine && mine.state === 'ringing')
  })

  async function answerIncoming(call: OrbitCall, accept: boolean) {
    setDismissed((d) => (accept ? d : [...d, call.id]))
    await run(async () => {
      await send(`/api/orbit/${call.threadId}/call`, { action: accept ? 'accept' : 'decline', callId: call.id })
    })
    if (accept) {
      setActiveId(call.threadId)
      setTab('chats')
    }
  }

  return (
    <>
      <div role="tablist" aria-label="Orbit sections" className="grid grid-cols-3 gap-1 rounded-xl border border-border bg-card/70 p-1 sm:max-w-md">
        {(['chats', 'friends', 'calls'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('rounded-lg px-3 py-2 text-sm font-medium', tab === t ? 'bg-primary/25 text-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            {TAB_LABEL[t]}
            {t === 'friends' && lists && lists.incoming.length > 0 ? (
              <span className="ml-1.5 rounded-full bg-destructive px-1.5 text-[10px] text-white">{lists.incoming.length}</span>
            ) : null}
            {t === 'chats' && threads.some((th) => th.unread > 0) ? (
              <span className="ml-1.5 inline-block size-1.5 rounded-full bg-primary align-middle" aria-label="Unread messages" />
            ) : null}
          </button>
        ))}
      </div>

      {tab === 'calls' ? (
        <section className="rounded-2xl border border-border bg-card p-4 sm:p-6" aria-label="FaceTime calls in The Orbit">
          <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['1-on-1 FaceTime', 'Private video and voice calls between accepted friends.'],
              ['Group video calls', 'Start a group call from any Group or Squad Orbit chat.'],
              ['Squad screen share', 'Share your screen inside a squad call or live room.'],
              ['Watch Parties', 'Go Live in a chat and watch together in the Orbit room.'],
            ].map(([title, text]) => (
              <div key={title} className="rounded-xl border border-white/5 bg-white/[0.03] p-3">
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-xs text-pretty text-muted-foreground">{text}</p>
              </div>
            ))}
          </div>
          <FaceTimeHome viewer={{ userId: viewerId, tag: viewerTag ?? 'player', avatar: viewerAvatar }} />
        </section>
      ) : (
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <aside className="rounded-2xl border border-border bg-card p-4">

          {error ? (
            <p role="alert" className="mb-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          ) : null}

          {tab === 'friends' ? (
            <FriendsPanel lists={lists} online={onlineFriends} onChat={openChat} run={run} />
          ) : (
            <ChatList
              threads={threads}
              friends={lists?.friends ?? []}
              activeId={activeId}
              viewerId={viewerId}
              onSelect={selectThread}
              onCreated={selectThread}
              onEndLive={endOrbitLive}
              run={run}
            />
          )}
        </aside>

        <section className="min-h-[28rem] rounded-2xl border border-border bg-card">
          {active ? (
            <ChatPanel
              key={active.id}
              thread={active}
              viewerId={viewerId}
              onLive={() => router.push(`/live/orbit-${active.id}`)}
              onEndLive={() => endOrbitLive(active.id)}
              onRemoved={() => setActiveId(null)}
              run={run}
            />
          ) : (
            <div className="flex h-full min-h-[28rem] flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
              <MessageCircle className="size-8 text-accent" aria-hidden="true" />
              <p className="text-pretty">Pick a chat, or message a friend to open your private Orbit.</p>
            </div>
          )}
        </section>
      </div>
      )}

      {incoming ? <IncomingCallModal call={incoming} viewerId={viewerId} onAnswer={answerIncoming} /> : null}
    </>
  )
}

function IncomingCallModal({
  call,
  viewerId,
  onAnswer,
}: {
  call: OrbitCall
  viewerId: string
  onAnswer: (call: OrbitCall, accept: boolean) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  useDeepSpaceRingtone(true)
  const host = call.participants.find((p) => p.userId === call.hostId)
  const others = call.participants.filter((p) => p.state === 'joined' && p.userId !== viewerId)

  async function respond(accept: boolean) {
    if (busy) return
    setBusy(true)
    try {
      await onAnswer(call, accept)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Incoming video call">
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#0b1020] p-6 text-center text-white shadow-2xl">
        <div className="mx-auto mb-3 flex size-14 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-300">
          <PhoneIncoming className="size-7 animate-pulse" aria-hidden />
        </div>
        <p className="text-xs font-bold tracking-widest text-emerald-300 uppercase">Incoming video call</p>
        <div className="mt-4 flex flex-col items-center gap-2">
          <div className="flex items-center justify-center">
            <PlayerAvatar avatar={host?.avatar ?? ''} tag={host?.tag ?? call.hostTag} className="size-20 rounded-3xl text-2xl ring-4 ring-emerald-400/40" />
          </div>
          <h2 className="text-xl font-bold">{host?.tag ?? call.hostTag}</h2>
          <p className="text-sm text-slate-300">
            {call.threadTitle}
            {others.length > 0 ? ` · ${others.map((p) => p.tag).join(', ')} ${others.length === 1 ? 'is' : 'are'} in the call` : ''}
          </p>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => void respond(false)}
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-red-600 text-sm font-bold text-white hover:bg-red-500 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
          >
            <PhoneOff className="size-4" aria-hidden />
            Decline
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void respond(true)}
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-emerald-500 text-sm font-bold text-emerald-950 hover:bg-emerald-400 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60"
          >
            <Phone className="size-4" aria-hidden />
            Accept
          </button>
        </div>
      </div>
    </div>
  )
}

function OnlineDot({ online, className }: { online: boolean; className?: string }) {
  if (!online) return null
  return (
    <span
      className={cn('absolute -right-0.5 -bottom-0.5 size-3 rounded-full border-2 border-card bg-emerald-400', className)}
      title="Online"
      aria-label="Online"
    />
  )
}

function PersonRow({ card, online, onChat, children }: { card: FriendCard; online: boolean; onChat: () => void; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[0.03] p-2.5">
      <button
        type="button"
        onClick={onChat}
        className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="relative shrink-0">
          <PlayerAvatar avatar={card.avatar} tag={card.tag} className="size-9 rounded-xl text-xs" />
          <OnlineDot online={online} className="border-[#0f1120]" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{card.tag}</span>
          {card.live ? (
            <LiveBadge viewers={card.viewers} />
          ) : (
            <span className={cn('block text-xs', online ? 'text-emerald-400' : 'text-muted-foreground')}>{online ? 'Online' : 'Offline'}</span>
          )}
        </span>
      </button>
      <div className="flex shrink-0 items-center gap-0.5">
        {children}
        <Link
          href={`/profile/${encodeURIComponent(card.tag)}`}
          aria-label={`View ${card.tag}'s profile`}
          title="View profile"
          className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
        >
          <UserRound className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </li>
  )
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground"
    >
      {children}
    </button>
  )
}

function FriendsPanel({
  lists,
  online,
  onChat,
  run,
}: {
  lists: FriendLists | undefined
  online: Set<string>
  onChat: (id: string) => void
  run: (task: () => Promise<unknown>) => Promise<void>
}) {
  const [handle, setHandle] = useState('')
  const act = (action: string, userId: string) => run(() => send(FRIENDS_KEY, { action, userId }))

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const value = handle.trim()
          if (!value) return
          void run(() => send(FRIENDS_KEY, { action: 'request', handle: value })).then(() => setHandle(''))
        }}
      >
        <label className="sr-only" htmlFor="friend-handle">Add friend by username</label>
        <input
          id="friend-handle"
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          placeholder="Add by username"
          maxLength={32}
          className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm"
        />
        <Button type="submit" size="sm" aria-label="Send friend request"><UserPlus className="size-4" aria-hidden="true" /></Button>
      </form>

      {lists?.incoming.length ? (
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Requests</h3>
          <ul className="flex flex-col gap-2">
            {lists.incoming.map((c) => (
              <PersonRow key={c.userId} card={c} online={online.has(c.userId)} onChat={() => onChat(c.userId)}>
                <IconBtn label={`Accept ${c.tag}`} onClick={() => void act('accept', c.userId)}><Check className="size-4 text-success" aria-hidden="true" /></IconBtn>
                <IconBtn label={`Decline ${c.tag}`} onClick={() => void act('decline', c.userId)}><X className="size-4" aria-hidden="true" /></IconBtn>
              </PersonRow>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Friends</h3>
        {lists?.friends.length ? (
          <ul className="flex flex-col gap-2">
            {lists.friends.map((c) => (
              <PersonRow key={c.userId} card={c} online={online.has(c.userId)} onChat={() => onChat(c.userId)}>
                {c.liveHref ? (
                  <Link href={c.liveHref} aria-label={`Watch ${c.tag} live`} title="Watch live" className="flex size-8 items-center justify-center rounded-lg text-destructive hover:bg-white/10">
                    <Radio className="size-4" aria-hidden="true" />
                  </Link>
                ) : null}
                <IconBtn label={`Message ${c.tag}`} onClick={() => onChat(c.userId)}><MessageCircle className="size-4" aria-hidden="true" /></IconBtn>
                <IconBtn label={`Remove ${c.tag}`} onClick={() => void act('remove', c.userId)}><X className="size-4" aria-hidden="true" /></IconBtn>
              </PersonRow>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No friends yet. Search a player and send a request.</p>
        )}
      </div>

      {lists?.outgoing.length ? (
        <div>
          <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">Sent</h3>
          <ul className="flex flex-col gap-2">
            {lists.outgoing.map((c) => (
              <PersonRow key={c.userId} card={c} online={online.has(c.userId)} onChat={() => onChat(c.userId)}>
                <IconBtn label={`Cancel request to ${c.tag}`} onClick={() => void act('cancel', c.userId)}><X className="size-4" aria-hidden="true" /></IconBtn>
              </PersonRow>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function ChatList({
  threads,
  friends,
  activeId,
  viewerId,
  onSelect,
  onCreated,
  onEndLive,
  run,
}: {
  threads: OrbitThread[]
  friends: FriendCard[]
  activeId: string | null
  viewerId: string
  onSelect: (id: string) => void
  onCreated: (id: string) => void
  onEndLive: (threadId: string) => Promise<void>
  run: (task: () => Promise<unknown>) => Promise<void>
}) {
  const [creating, setCreating] = useState(false)
  const [kind, setKind] = useState<'group' | 'squad'>('group')
  const [name, setName] = useState('')
  const [picked, setPicked] = useState<string[]>([])

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {(['group', 'squad'] as const).map((k) => (
          <Button
            key={k}
            variant="outline"
            size="sm"
            aria-pressed={creating && kind === k}
            onClick={() => {
              setCreating((v) => (kind === k ? !v : true))
              setKind(k)
            }}
            className="justify-start gap-2"
          >
            <Plus className="size-4" aria-hidden="true" /> {k === 'group' ? 'New group' : 'New squad'}
          </Button>
        ))}
      </div>
      {creating ? (
        <form
          className="flex flex-col gap-2 rounded-xl border border-white/10 p-3"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              const { threadId } = await send(THREADS_KEY, { name, memberIds: picked, kind })
              onCreated(threadId)
              setCreating(false)
              setName('')
              setPicked([])
            })
          }}
        >
          <label className="sr-only" htmlFor="squad-name">{kind === 'group' ? 'Group name' : 'Squad name'}</label>
          <input id="squad-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'group' ? 'Group name' : 'Squad name'} maxLength={40} className="h-9 rounded-lg border border-border bg-background px-3 text-sm" />
          <div className="flex max-h-36 flex-col gap-1 overflow-y-auto">
            {friends.length === 0 ? <p className="text-xs text-muted-foreground">Add friends first.</p> : null}
            {friends.map((f) => (
              <label key={f.userId} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={picked.includes(f.userId)}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, f.userId] : p.filter((x) => x !== f.userId)))}
                />
                {f.tag}
              </label>
            ))}
          </div>
          <Button type="submit" size="sm" disabled={name.trim().length < 2 || picked.length === 0}>Create</Button>
        </form>
      ) : null}
      <ul className="flex flex-col gap-1.5">
        {threads.map((t) => {
          const other = t.kind === 'dm' ? t.members.find((m) => m.userId !== viewerId) : null
          const onlineCount = t.members.filter((m) => m.online && m.userId !== viewerId).length
          const host = t.liveHostId === viewerId
          return (
            <li key={t.id} className="relative">
              <button
                type="button"
                onClick={() => onSelect(t.id)}
                aria-current={t.id === activeId ? 'true' : undefined}
                className={cn('flex w-full items-center gap-3 rounded-xl border border-white/5 p-2.5 text-left hover:bg-white/5', t.id === activeId && 'border-accent/50 bg-accent/10')}
              >
                {t.kind !== 'dm' ? (
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/20"><Users className="size-4" aria-hidden="true" /></span>
                ) : (
                  <span className="relative shrink-0">
                    <PlayerAvatar avatar={other?.avatar ?? t.members.find((m) => m.tag === t.title)?.avatar ?? ''} tag={t.title} className="size-9 rounded-xl text-xs" />
                    <OnlineDot online={Boolean(other?.online)} className="border-card" />
                  </span>
                )}
                <span className={cn('min-w-0 flex-1', t.liveActive && host && 'pr-16')}>
                  <span className="flex items-center gap-2 text-sm font-semibold">
                    <span className="truncate">{t.title}</span>
                    {t.liveActive ? <LiveBadge /> : null}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {t.kind === 'dm'
                      ? other?.online
                        ? 'Online'
                        : 'Offline'
                      : `${t.members.length} members${onlineCount > 0 ? ` · ${onlineCount} online` : ''}`}
                    {t.lastMessage ? ` · ${t.lastMessage}` : ''}
                  </span>
                </span>
                {t.unread > 0 ? <span className="rounded-full bg-primary px-2 text-xs font-bold text-primary-foreground">{t.unread}</span> : null}
              </button>
              {t.liveActive && host ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    void onEndLive(t.id)
                  }}
                  className="absolute right-2 bottom-2 rounded-full border border-red-400/40 bg-red-500/15 px-2.5 py-1 text-[10px] font-bold text-red-300 hover:bg-red-500/25"
                  aria-label={`End live session in ${t.title}`}
                >
                  End session
                </button>
              ) : null}
            </li>
          )
        })}
        {threads.length === 0 ? <li className="text-sm text-muted-foreground">No chats yet. Message a friend to start one.</li> : null}
      </ul>
    </div>
  )
}

type ThreadCallResponse = { call: OrbitCall | null; signals: unknown[] }

function ChatPanel({
  thread,
  viewerId,
  onLive,
  onEndLive,
  onRemoved,
  run,
}: {
  thread: OrbitThread
  viewerId: string
  onLive: () => void
  onEndLive: () => Promise<void>
  onRemoved: () => void
  run: (task: () => Promise<unknown>) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [confirmingRemove, setConfirmingRemove] = useState(false)
  const isGroup = thread.kind !== 'dm'

  async function removeThisChat() {
    await run(async () => {
      const res = await fetch(`/api/orbit/${thread.id}`, { method: 'DELETE' })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(typeof json.error === 'string' ? json.error : 'Could not remove this chat.')
      onRemoved()
    })
  }
  const key = `/api/orbit/${thread.id}`
  const callKey = `/api/orbit/${thread.id}/call`
  const { data, mutate } = useSWR<{ messages: OrbitMessage[]; liveActive: boolean; liveHostId: string | null }>(key, fetcher, { refreshInterval: 2500 })
  const { data: callResp, mutate: mutateCall } = useSWR<ThreadCallResponse>(callKey, fetcher, {
    refreshInterval: 1500,
    shouldRetryOnError: false,
  })
  const messages = useMemo(() => data?.messages ?? [], [data])
  const liveActive = data?.liveActive ?? thread.liveActive
  const liveHostId = data?.liveHostId ?? thread.liveHostId
  const call = callResp?.call ?? null
  const myPart = call?.participants.find((p) => p.userId === viewerId)
  const inCall = Boolean(call && call.status !== 'ended' && myPart?.state === 'joined')
  const other = thread.kind === 'dm' ? thread.members.find((m) => m.userId !== viewerId) : null
  const onlineCount = thread.members.filter((m) => m.online).length
  const seenCallId = useRef<string | null>(null)

  // When another member starts a call, refresh the thread list so the chat list and modal stay in sync.
  useEffect(() => {
    const id = call?.id ?? null
    if (seenCallId.current === id) return
    seenCallId.current = id
    void globalMutate(THREADS_KEY)
  }, [call?.id])

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setText('')
    await run(() => send(key, { body }))
    await mutate()
  }

  async function startCall() {
    await run(async () => {
      await send(callKey, { action: 'start' })
      await mutateCall()
    })
  }

  async function callAction(action: 'accept' | 'decline') {
    if (!call) return
    await run(async () => {
      await send(callKey, { action, callId: call.id })
      await mutateCall()
    })
  }

  async function startLive() {
    await run(() => send(key, { action: 'live-start' }))
    onLive()
  }

  const hasLiveCall = Boolean(call && call.status !== 'ended')
  const ringing = Boolean(call && call.status === 'ringing')

  return (
    <div className="flex h-[32rem] max-h-[80vh] flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 p-3">
        <div className="mr-auto min-w-0">
          <h2 className="truncate text-base font-semibold">{thread.title}</h2>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {thread.kind === 'dm' ? (
              <>
                <span className={cn('size-1.5 rounded-full', other?.online ? 'bg-emerald-400' : 'bg-zinc-500')} aria-hidden />
                {other?.online ? 'Online' : 'Offline'}
              </>
            ) : (
              <>
                <Users className="size-3" aria-hidden />
                {thread.members.length} members{onlineCount > 0 ? ` · ${onlineCount} online` : ''}
              </>
            )}
          </p>
        </div>

        {!inCall && myPart?.state === 'ringing' && call ? (
          <>
            <Button size="sm" onClick={() => void callAction('accept')} className="gap-2 bg-emerald-500 text-emerald-950 hover:bg-emerald-400">
              <Phone className="size-4" aria-hidden="true" /> Accept call
            </Button>
            <Button size="sm" variant="outline" onClick={() => void callAction('decline')} className="gap-2">
              <PhoneOff className="size-4" aria-hidden="true" /> Decline
            </Button>
          </>
        ) : !hasLiveCall && isGroup ? (
          <Button size="sm" onClick={() => void startCall()} className="gap-2" aria-label="Start a group video call">
            <Phone className="size-4" aria-hidden="true" /> Group call
          </Button>
        ) : null}

        {thread.kind === 'dm' && other ? (
          <>
            <FaceTimeCallButton
              friend={{ userId: other.userId, tag: other.tag, avatar: other.avatar }}
              kind="video"
              label="FaceTime"
              className="h-8 gap-1.5 px-2.5 text-xs"
            />
            <FaceTimeCallButton
              friend={{ userId: other.userId, tag: other.tag, avatar: other.avatar }}
              kind="audio"
              compact
              className="size-8 border-white/10 bg-transparent p-0"
            />
          </>
        ) : null}

        {liveActive ? (
          <>
            <Button size="sm" onClick={onLive} className="gap-2">
              <Radio className="size-4" aria-hidden="true" /> Join live
            </Button>
            {liveHostId === viewerId ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => void onEndLive()}
                className="gap-2 border-red-400/40 text-red-300 hover:bg-red-500/10"
              >
                <X className="size-4" aria-hidden="true" /> End session
              </Button>
            ) : null}
          </>
        ) : (
          <Button size="sm" variant="outline" onClick={() => void startLive()} className="gap-2" aria-label={thread.kind === 'dm' ? 'Start an Orbit Live session' : 'Start a squad Orbit Live session'}>
            <Radio className="size-4" aria-hidden="true" /> Go Live
          </Button>
        )}

        <Button size="sm" variant="outline" onClick={() => void run(() => send(key, { action: 'invite' })).then(() => mutate())} className="gap-2">
          <Swords className="size-4" aria-hidden="true" /> Invite
        </Button>

        {isGroup ? (
          confirmingRemove ? (
            <span className="flex items-center gap-1.5" role="group" aria-label="Confirm removing this chat">
              <Button size="sm" variant="outline" onClick={() => void removeThisChat()} className="gap-1.5 border-red-400/50 bg-red-500/15 text-red-200 hover:bg-red-500/25">
                <Trash2 className="size-4" aria-hidden="true" /> Confirm
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmingRemove(false)}>
                Cancel
              </Button>
            </span>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setConfirmingRemove(true)}
              className="gap-2 border-red-400/30 text-red-300 hover:bg-red-500/10"
              aria-label={`Delete or leave ${thread.title}`}
            >
              <Trash2 className="size-4" aria-hidden="true" /> Delete
            </Button>
          )
        ) : null}
      </header>

      {inCall && call ? (
        <OrbitCallPanel
          key={call.id}
          thread={thread}
          call={call}
          viewerId={viewerId}
          onInvite={() => run(() => send(key, { action: 'invite' }))}
          onEnded={() => {
            void mutateCall()
            void refreshThreads()
          }}
        />
      ) : (
        <>
          <ol aria-live="polite" className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
            {messages.map((m) => {
              const mine = m.userId === viewerId
              if (m.kind === 'call') {
                return (
                  <li key={m.id} className="self-center rounded-full bg-white/5 px-3 py-1 text-xs text-muted-foreground">
                    {m.tag} started a video call
                  </li>
                )
              }
              if (m.kind !== 'text') {
                return (
                  <li key={m.id} className="self-center rounded-full bg-white/5 px-3 py-1 text-xs text-muted-foreground">
                    {m.tag} {m.body}
                    {m.kind === 'live' && liveActive ? (
                      <button type="button" onClick={onLive} className="ml-2 text-accent underline">
                        Join
                      </button>
                    ) : null}
                    {m.kind === 'invite' ? <Link href="/matchmaking" className="ml-2 text-accent underline">Matchmaking</Link> : null}
                  </li>
                )
              }
              return (
                <li key={m.id} className={cn('max-w-[80%] rounded-2xl px-3 py-2 text-sm', mine ? 'self-end bg-primary/30' : 'self-start bg-white/5')}>
                  {!mine ? <span className="block text-xs font-semibold text-accent">{m.tag}</span> : null}
                  <span className="break-words whitespace-pre-wrap">{m.body}</span>
                </li>
              )
            })}
            {messages.length === 0 ? <li className="m-auto text-sm text-muted-foreground">Say hello. This Orbit is private to its members.</li> : null}
          </ol>

          {ringing && myPart?.state === 'ringing' && call ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-emerald-500/10 px-3 py-2 text-sm">
              <span className="font-semibold text-emerald-200">
                {call.hostTag} is calling{thread.kind !== 'dm' ? ` · ${thread.title}` : ''}
              </span>
              <span className="flex gap-2">
                <Button size="sm" onClick={() => void callAction('accept')} className="gap-1.5 bg-emerald-500 text-emerald-950 hover:bg-emerald-400">
                  <Phone className="size-3.5" aria-hidden="true" /> Accept
                </Button>
                <Button size="sm" variant="outline" onClick={() => void callAction('decline')} className="gap-1.5">
                  <PhoneOff className="size-3.5" aria-hidden="true" /> Decline
                </Button>
              </span>
            </div>
          ) : null}

          <form onSubmit={submit} className="flex gap-2 border-t border-white/10 p-3">
            <label htmlFor="orbit-message" className="sr-only">Message</label>
            <input id="orbit-message" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Message" className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm" />
            <Button type="submit" aria-label="Send message"><Send className="size-4" aria-hidden="true" /></Button>
          </form>
        </>
      )}
    </div>
  )

  async function refreshThreads() {
    await globalMutate(THREADS_KEY)
  }
}
