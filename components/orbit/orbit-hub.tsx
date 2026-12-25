'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import useSWR, { mutate as globalMutate } from 'swr'
import { Check, MessageCircle, Phone, Plus, Radio, Send, Swords, UserPlus, Users, Video, X } from 'lucide-react'
import { LiveBadge } from '@/components/live-badge'
import { PlayerAvatar } from '@/components/player-avatar'
import { Button } from '@/components/ui/button'
import type { FriendCard, FriendLists } from '@/lib/social/friends'
import type { OrbitMessage, OrbitThread } from '@/lib/social/orbit'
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
  if (!res.ok) throw new Error(json.error ?? 'Request failed')
  return json
}

type Tab = 'chats' | 'friends'

export function OrbitHub({ viewerId, initialThreadId }: { viewerId: string; initialThreadId?: string }) {
  const router = useRouter()
  const [tab, setTab] = useState<Tab>(initialThreadId ? 'chats' : 'friends')
  const [activeId, setActiveId] = useState<string | null>(initialThreadId ?? null)
  const [error, setError] = useState('')
  const friendsKey = '/api/friends'
  const threadsKey = '/api/orbit'
  const { data: lists } = useSWR<FriendLists>(friendsKey, fetcher, { refreshInterval: 8000 })
  const { data: threadData } = useSWR<{ threads: OrbitThread[] }>(threadsKey, fetcher, { refreshInterval: 5000 })
  const threads = threadData?.threads ?? []
  const active = threads.find((t) => t.id === activeId) ?? null

  async function run(task: () => Promise<unknown>) {
    setError('')
    try {
      await task()
      await Promise.all([globalMutate(friendsKey), globalMutate(threadsKey)])
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    }
  }

  async function openChat(friendId: string) {
    await run(async () => {
      const { threadId } = await send(threadsKey, { friendId })
      setActiveId(threadId)
      setTab('chats')
    })
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <aside className="rounded-2xl border border-border bg-card p-4">
        <div role="tablist" aria-label="Orbit sections" className="mb-4 grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
          {(['chats', 'friends'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn('rounded-lg px-3 py-2 text-sm font-medium capitalize', tab === t ? 'bg-primary/25 text-foreground' : 'text-muted-foreground')}
            >
              {t}
              {t === 'friends' && lists && lists.incoming.length > 0 ? (
                <span className="ml-1.5 rounded-full bg-destructive px-1.5 text-[10px] text-white">{lists.incoming.length}</span>
              ) : null}
            </button>
          ))}
        </div>

        {error ? (
          <p role="alert" className="mb-3 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        {tab === 'friends' ? (
          <FriendsPanel lists={lists} onChat={openChat} run={run} />
        ) : (
          <ChatList threads={threads} friends={lists?.friends ?? []} activeId={activeId} onSelect={setActiveId} run={run} onCreated={setActiveId} />
        )}
      </aside>

      <section className="min-h-[28rem] rounded-2xl border border-border bg-card">
        {active ? (
          <ChatPanel key={active.id} thread={active} viewerId={viewerId} onLive={() => router.push(`/live/orbit-${active.id}`)} run={run} />
        ) : (
          <div className="flex h-full min-h-[28rem] flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
            <MessageCircle className="size-8 text-accent" aria-hidden="true" />
            <p className="text-pretty">Pick a chat, or message a friend to open your private Orbit.</p>
          </div>
        )}
      </section>
    </div>
  )
}

function PersonRow({ card, children }: { card: FriendCard; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] p-2.5">
      <Link href={`/profile/${card.tag}`} className="flex min-w-0 flex-1 items-center gap-3">
        <PlayerAvatar avatar={card.avatar} tag={card.tag} className="size-9 rounded-xl text-xs" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{card.tag}</span>
          {card.live ? <LiveBadge viewers={card.viewers} /> : null}
        </span>
      </Link>
      <div className="flex shrink-0 items-center gap-1">{children}</div>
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
  onChat,
  run,
}: {
  lists: FriendLists | undefined
  onChat: (id: string) => void
  run: (task: () => Promise<unknown>) => Promise<void>
}) {
  const [handle, setHandle] = useState('')
  const act = (action: string, userId: string) => run(() => send('/api/friends', { action, userId }))

  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const value = handle.trim()
          if (!value) return
          void run(() => send('/api/friends', { action: 'request', handle: value })).then(() => setHandle(''))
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
              <PersonRow key={c.userId} card={c}>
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
              <PersonRow key={c.userId} card={c}>
                {c.liveHref ? (
                  <Link href={c.liveHref} aria-label={`Watch ${c.tag} live`} title="Watch live" className="flex size-10 items-center justify-center rounded-lg text-destructive hover:bg-white/10">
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
              <PersonRow key={c.userId} card={c}>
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
  onSelect,
  onCreated,
  run,
}: {
  threads: OrbitThread[]
  friends: FriendCard[]
  activeId: string | null
  onSelect: (id: string) => void
  onCreated: (id: string) => void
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
              const { threadId } = await send('/api/orbit', { name, memberIds: picked, kind })
              onCreated(threadId)
              setCreating(false)
              setName('')
              setPicked([])
            })
          }}
        >
          <label className="sr-only" htmlFor="squad-name">Squad name</label>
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
        {threads.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onSelect(t.id)}
              aria-current={t.id === activeId ? 'true' : undefined}
              className={cn('flex w-full items-center gap-3 rounded-xl border border-white/5 p-2.5 text-left hover:bg-white/5', t.id === activeId && 'border-accent/50 bg-accent/10')}
            >
              {t.kind !== 'dm' ? (
                <span className="flex size-9 items-center justify-center rounded-xl bg-primary/20"><Users className="size-4" aria-hidden="true" /></span>
              ) : (
                <PlayerAvatar avatar={t.members.find((m) => m.tag === t.title)?.avatar ?? ''} tag={t.title} className="size-9 rounded-xl text-xs" />
              )}
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold">
                  <span className="truncate">{t.title}</span>
                  {t.liveActive ? <LiveBadge /> : null}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{t.lastMessage || 'No messages yet'}</span>
              </span>
              {t.unread > 0 ? <span className="rounded-full bg-primary px-2 text-xs font-bold text-primary-foreground">{t.unread}</span> : null}
            </button>
          </li>
        ))}
        {threads.length === 0 ? <li className="text-sm text-muted-foreground">No chats yet. Message a friend to start one.</li> : null}
      </ul>
    </div>
  )
}

function ChatPanel({
  thread,
  viewerId,
  onLive,
  run,
}: {
  thread: OrbitThread
  viewerId: string
  onLive: () => void
  run: (task: () => Promise<unknown>) => Promise<void>
}) {
  const [text, setText] = useState('')
  const key = `/api/orbit/${thread.id}`
  const { data, mutate } = useSWR<{ messages: OrbitMessage[]; liveActive: boolean }>(key, fetcher, { refreshInterval: 2500 })
  const [log, setLog] = useState<OrbitMessage[]>([])
  const messages = useMemo(() => {
    const seen = new Set<number>()
    return [...log, ...(data?.messages ?? [])].filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true))).sort((a, b) => a.id - b.id)
  }, [log, data])
  const liveActive = data?.liveActive ?? thread.liveActive

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setText('')
    await run(() => send(key, { body }))
    await mutate()
  }

  async function startLive() {
    await run(() => send(key, { action: 'live-start' }))
    onLive()
  }

  // Fetched pages only return rows after the last read id on the server, so keep what we have already shown.
  if (data?.messages.length && data.messages.some((m) => !log.some((l) => l.id === m.id))) setLog((l) => [...l, ...data.messages.filter((m) => !l.some((x) => x.id === m.id))])

  return (
    <div className="flex h-[32rem] flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-white/10 p-3">
        <h2 className="mr-auto truncate text-base font-semibold">{thread.title}</h2>
        {liveActive ? (
          <Button size="sm" onClick={onLive} className="gap-2">
            <Phone className="size-4" aria-hidden="true" /> {thread.kind === 'dm' ? 'Join call' : 'Join squad call'}
          </Button>
        ) : (
          <Button size="sm" onClick={() => void startLive()} className="gap-2" aria-label={thread.kind === 'dm' ? 'Start a call' : 'Start a squad call'}>
            <Phone className="size-4" aria-hidden="true" /> {thread.kind === 'dm' ? 'Call' : 'Call squad'}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => void run(() => send(key, { action: 'invite' })).then(() => mutate())} className="gap-2">
          <Swords className="size-4" aria-hidden="true" /> Invite to match
        </Button>
      </header>
      <ol aria-live="polite" className="flex flex-1 flex-col gap-2 overflow-y-auto p-3">
        {messages.map((m) => {
          const mine = m.userId === viewerId
          if (m.kind !== 'text') {
            return (
              <li key={m.id} className="self-center rounded-full bg-white/5 px-3 py-1 text-xs text-muted-foreground">
                {m.tag} {m.body}
                {m.kind === 'live' ? <Link href={`/live/orbit-${thread.id}`} className="ml-2 text-accent underline">Join</Link> : null}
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
      <form onSubmit={submit} className="flex gap-2 border-t border-white/10 p-3">
        <label htmlFor="orbit-message" className="sr-only">Message</label>
        <input id="orbit-message" value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="Message" className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm" />
        <Button type="submit" aria-label="Send message"><Send className="size-4" aria-hidden="true" /></Button>
      </form>
    </div>
  )
}
