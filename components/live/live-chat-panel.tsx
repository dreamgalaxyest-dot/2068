'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { Heart, MessageCircle, Send } from 'lucide-react'
import { cn } from '@/lib/utils'

type Message = { id: number; name: string; body: string; isBroadcaster: boolean; isOracle?: boolean; createdAt: string }
type Reaction = { id: number; name: string; emoji: string; createdAt: string; mine: boolean }
type ReactionData = { reactions: Reaction[]; counts: Record<string, number>; total: number }

/** DG like reactions shared by the chat panel and the video overlay. */
export const DG_REACTIONS = [
  { emoji: '🌌', label: 'Galaxy' },
  { emoji: '🚀', label: 'Hype' },
  { emoji: '🔥', label: 'Fire' },
  { emoji: '💜', label: 'Love' },
  { emoji: '🏆', label: 'GG' },
  { emoji: '👏', label: 'Clap' },
] as const

const messagesKey = (roomId: string) => `/api/live-chat/${encodeURIComponent(roomId)}`
const reactionsKey = (roomId: string) => `${messagesKey(roomId)}/reactions`

const jsonFetcher = <T,>(url: string) =>
  fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error('live-chat'))))

function useMessages(roomId: string) {
  return useSWR<{ messages: Message[] }>(messagesKey(roomId), jsonFetcher, {
    refreshInterval: 2000,
    revalidateOnFocus: true,
  })
}

function useReactions(roomId: string) {
  return useSWR<ReactionData>(reactionsKey(roomId), jsonFetcher, {
    refreshInterval: 1500,
    revalidateOnFocus: true,
  })
}

async function sendReaction(roomId: string, emoji: string): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(reactionsKey(roomId), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ emoji }),
  }).catch(() => null)
  if (res?.ok) return { ok: true }
  const payload = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {}
  return { ok: false, error: typeof payload.error === 'string' ? payload.error : 'Could not send the reaction.' }
}

function floatLeft(id: number) {
  return 8 + ((id * 37) % 80)
}

/**
 * Floating DG emoji reactions over a live video area. New reactions rise from the bottom once and fade out.
 * Purely visual, so it never blocks taps on the video or controls.
 */
export function ReactionFloats({ roomId, className }: { roomId: string; className?: string }) {
  const { data } = useReactions(roomId)
  const reactions = data?.reactions ?? []
  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 z-30 overflow-hidden', className)}>
      {reactions.map((r) => (
        <span
          key={r.id}
          title={r.name}
          style={{ left: `${floatLeft(r.id)}%`, animationDelay: `${(r.id % 5) * 0.12}s` }}
          className="dg-reaction-float absolute bottom-24 text-3xl drop-shadow-[0_0_12px_rgba(34,211,238,0.75)] select-none"
        >
          {r.emoji}
        </span>
      ))}
    </div>
  )
}

/** Read-only chat + like counter for the broadcaster's full-screen stage, so streamers see the crowd. */
export function LiveChatOverlay({ roomId, className }: { roomId: string; className?: string }) {
  const { data } = useMessages(roomId)
  const { data: reactionData } = useReactions(roomId)
  const latest = (data?.messages ?? []).slice(-4)
  const total = reactionData?.total ?? 0
  return (
    <div className={cn('pointer-events-none flex flex-col items-start gap-1.5', className)}>
      {total > 0 ? (
        <p className="flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
          <Heart className="size-3.5 text-pink-400" aria-hidden />
          {total.toLocaleString()} DG likes
        </p>
      ) : null}
      {latest.map((m) => (
        <p key={m.id} className="w-fit max-w-[85%] rounded-2xl bg-black/45 px-3 py-1.5 text-sm text-pretty break-words text-white backdrop-blur-md">
          <span className={cn('mr-1.5 font-bold', m.isBroadcaster ? 'text-primary' : 'text-cyan-300')}>
            {m.name}
            {m.isBroadcaster ? <span className="ml-1 rounded bg-primary px-1 py-0.5 text-[10px] font-bold text-primary-foreground">HOST</span> : null}
            {m.isOracle ? <span className="ml-1 rounded bg-gold px-1 py-0.5 text-[10px] font-bold text-black">DAILY CLOUT ORACLE</span> : null}
          </span>
          {m.body}
        </p>
      ))}
    </div>
  )
}

/** Real chat and DG like reactions for a live room, backed by the database. Signed-in viewers can post chat; anyone can like. */
export function LiveChatPanel({ roomId, signedIn, className }: { roomId: string; signedIn: boolean; className?: string }) {
  const { data, mutate } = useMessages(roomId)
  const { data: reactionData, mutate: mutateReactions } = useReactions(roomId)
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [reacting, setReacting] = useState<string | null>(null)
  const [reactionError, setReactionError] = useState<string | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const stickRef = useRef(true)
  const messages = data?.messages ?? []
  const lastId = messages[messages.length - 1]?.id
  const counts = reactionData?.counts ?? {}
  const totalLikes = reactionData?.total ?? 0

  useEffect(() => {
    const list = listRef.current
    if (list && stickRef.current) list.scrollTop = list.scrollHeight
  }, [lastId])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const body = value.trim()
    if (!body || sending) return
    setSending(true)
    setError(null)
    const res = await fetch(messagesKey(roomId), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ body }),
    }).catch(() => null)
    setSending(false)
    if (!res?.ok) {
      const payload = res ? await res.json().catch(() => ({})) : {}
      setError(typeof payload?.error === 'string' ? payload.error : 'Could not send. Try again.')
      return
    }
    setValue('')
    stickRef.current = true
    void mutate()
  }

  async function react(emoji: string) {
    if (reacting) return
    setReacting(emoji)
    setReactionError(null)
    const result = await sendReaction(roomId, emoji)
    setReacting(null)
    if (!result.ok) {
      setReactionError(result.error ?? 'Could not send the reaction.')
      return
    }
    void mutateReactions()
  }

  return (
    <section aria-label="Live chat and reactions" className={cn('relative flex min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card', className)}>
      <ReactionFloats roomId={roomId} />
      <h2 className="flex items-center gap-2 border-b border-border px-3 py-2 text-sm font-semibold">
        <MessageCircle className="size-4 text-primary" aria-hidden />
        Live chat
        {totalLikes > 0 ? (
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-pink-500/15 px-2 py-0.5 text-[11px] font-semibold text-pink-300">
            <Heart className="size-3" aria-hidden />
            {totalLikes.toLocaleString()}
          </span>
        ) : null}
      </h2>
      <ul
        ref={listRef}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="relative z-10 flex h-72 flex-col gap-1.5 overflow-y-auto px-3 py-2 text-sm"
      >
        <li aria-hidden className="mt-auto" />
        {messages.length === 0 ? <li className="text-xs text-muted-foreground">No messages yet. Say hi.</li> : null}
        {messages.map((m) => (
          <li key={m.id} className="text-pretty break-words">
            <span className={`mr-1.5 font-bold ${m.isBroadcaster ? 'text-primary' : 'text-foreground'}`}>
              {m.name}
              {m.isBroadcaster ? <span className="ml-1 rounded bg-primary px-1 py-0.5 text-[10px] font-bold text-primary-foreground">HOST</span> : null}
              {m.isOracle ? <span className="ml-1 rounded bg-gold px-1 py-0.5 text-[10px] font-bold text-black">DAILY CLOUT ORACLE</span> : null}
            {m.isOracle ? <span className="ml-1 rounded bg-gold px-1 py-0.5 text-[10px] font-bold text-black">DAILY CLOUT ORACLE</span> : null}
            </span>
            {m.body}
          </li>
        ))}
      </ul>

      <div className="relative z-10 flex flex-col gap-1.5 border-t border-border p-2">
        <div role="group" aria-label="Like this stream" className="flex flex-wrap items-center gap-1.5">
          {DG_REACTIONS.map((r) => {
            const count = counts[r.emoji] ?? 0
            return (
              <button
                key={r.emoji}
                type="button"
                onClick={() => void react(r.emoji)}
                disabled={reacting === r.emoji}
                aria-label={`React with ${r.label}`}
                title={`${r.label}${count ? ` · ${count} likes` : ''}`}
                className={cn(
                  'flex h-9 min-w-9 items-center justify-center gap-1 rounded-full border border-border bg-secondary px-2.5 text-base transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50',
                  count > 0 && 'border-pink-500/40 bg-pink-500/10',
                )}
              >
                <span aria-hidden>{r.emoji}</span>
                {count > 0 ? <span className="text-xs font-semibold tabular-nums text-pink-200">{count}</span> : null}
              </button>
            )
          })}
        </div>
        {reactionError ? (
          <p role="alert" className="text-xs text-destructive">
            {reactionError}
          </p>
        ) : null}

        {signedIn ? (
          <form onSubmit={send} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <label htmlFor={`chat-${roomId}`} className="sr-only">
                Chat message
              </label>
              <input
                id={`chat-${roomId}`}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                maxLength={500}
                autoComplete="off"
                placeholder="Send a message"
                className="h-10 min-w-0 flex-1 rounded-lg bg-secondary px-3 text-sm placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !value.trim()}
                aria-label="Send message"
                className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
              >
                <Send className="size-4" aria-hidden />
              </button>
            </div>
            {error ? (
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}
          </form>
        ) : (
          <p className="text-xs text-muted-foreground">
            <Link href={`/sign-in?next=/live/${roomId}`} className="font-semibold text-foreground underline underline-offset-4">
              Sign in
            </Link>{' '}
            to chat. You can like the stream without signing in.
          </p>
        )}
      </div>
    </section>
  )
}
