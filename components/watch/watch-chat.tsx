'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import useSWR from 'swr'
import { MessageCircle, Pin, Plus, Send, Vote } from 'lucide-react'
import { RankBadge } from '@/components/rank-badge'
import type { RankTier } from '@/lib/data'
import { OFFICIAL_TIERS } from '@/lib/tiers'
import { cn } from '@/lib/utils'

type ChatMessage = { id: number; name: string; body: string; isBroadcaster: boolean; isOracle?: boolean; createdAt: string }

const jsonFetcher = <T,>(url: string) =>
  fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error('live-chat'))))

const EMOTES: { token: string; emoji: string; label: string }[] = [
  { token: ':galaxy:', emoji: '🌌', label: 'Galaxy' },
  { token: ':hype:', emoji: '🚀', label: 'Hype' },
  { token: ':fire:', emoji: '🔥', label: 'Fire' },
  { token: ':love:', emoji: '💜', label: 'Love' },
  { token: ':gg:', emoji: '🏆', label: 'GG' },
  { token: ':clap:', emoji: '👏', label: 'Clap' },
]

const TIERS: RankTier[] = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Nebula', 'Supernova']

/** Stable 7-tier badge from the chatter's name. Real tier data can replace this when linked. */
function badgeFor(name: string): RankTier {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) % 1000
  const higher = OFFICIAL_TIERS.some((t) => t.tier === name)
  if (higher) return name as RankTier
  return TIERS[hash % TIERS.length]
}

/** Replaces :emote: tokens with custom DG emotes. */
function renderBody(body: string) {
  const parts: React.ReactNode[] = []
  let rest = body
  let key = 0
  while (rest.length > 0) {
    let earliest = -1
    let found: (typeof EMOTES)[number] | null = null
    for (const emote of EMOTES) {
      const idx = rest.indexOf(emote.token)
      if (idx !== -1 && (earliest === -1 || idx < earliest)) {
        earliest = idx
        found = emote
      }
    }
    if (!found) {
      parts.push(rest)
      break
    }
    if (earliest > 0) parts.push(rest.slice(0, earliest))
    parts.push(
      <span key={`e-${key++}`} title={found.label} className="mx-0.5 text-base" role="img" aria-label={found.label}>
        {found.emoji}
      </span>,
    )
    rest = rest.slice(earliest + found.token.length)
  }
  return parts
}

const POLL_OPTIONS = ['Main channel takes it', 'Co-stream clutch', 'Clip of the night']
const DEMO_PIN = 'Be kind in chat. Raid with /raid <channel>. No spam.'

/**
 * Fast, scrollable watch chat. It lives in its own column/box below the player on small screens,
 * so it can never overlap the video controls. Uses the shared DG live-chat API for messages.
 */
export function WatchChat({ roomId, channel }: { roomId: string; channel: string }) {
  const key = `/api/live-chat/${encodeURIComponent(roomId)}`
  const { data, error, mutate } = useSWR<{ messages: ChatMessage[] }>(key, jsonFetcher, {
    refreshInterval: 2000,
    revalidateOnFocus: true,
  })
  const messages = useMemo(() => data?.messages ?? [], [data])
  const [value, setValue] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const [pinned, setPinned] = useState(DEMO_PIN)
  const [pinnedId, setPinnedId] = useState<number | null>(null)
  const [pollOpen, setPollOpen] = useState(false)
  const [vote, setVote] = useState<number | null>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const stickRef = useRef(true)
  const lastId = messages[messages.length - 1]?.id ?? 0

  useEffect(() => {
    const list = listRef.current
    if (list && stickRef.current) list.scrollTop = list.scrollHeight
  }, [lastId])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const body = value.trim()
    if (!body || sending) return
    setSending(true)
    setSendError(null)
    const res = await fetch(key, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ body }),
    }).catch(() => null)
    setSending(false)
    if (!res?.ok) {
      const payload = res ? ((await res.json().catch(() => ({}))) as { error?: string }) : {}
      setSendError(typeof payload?.error === 'string' ? payload.error : 'Sign in to send messages.')
      return
    }
    setValue('')
    stickRef.current = true
    void mutate()
  }

  return (
    <section
      aria-label="Live chat"
      className="glass-card flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-card"
    >
      <h2 className="flex items-center gap-2 border-b border-border px-3 py-2 text-sm font-semibold">
        <MessageCircle className="size-4 text-primary" aria-hidden />
        Live chat
        <span className="ml-auto text-[11px] font-normal text-muted-foreground">#{channel}</span>
      </h2>

      {pinned ? (
        <div className="flex items-start gap-2 border-b border-border bg-primary/10 px-3 py-2 text-xs">
          <Pin className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 flex-1 text-pretty break-words">{pinned}</span>
        </div>
      ) : null}

      <div className="border-b border-border px-3 py-2">
        <button
          type="button"
          onClick={() => setPollOpen((v) => !v)}
          aria-expanded={pollOpen}
          className="flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
        >
          <Vote className="size-3.5" aria-hidden />
          {pollOpen ? 'Hide poll' : 'Community poll'}
        </button>
        {pollOpen ? (
          <div className="mt-2 flex flex-col gap-1.5">
            <p className="text-xs font-medium">What was the highlight?</p>
            {POLL_OPTIONS.map((option, i) => {
              const pct = vote === null ? 0 : vote === i ? 62 : 19
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setVote(i)}
                  aria-pressed={vote === i}
                  className={cn(
                    'relative overflow-hidden rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors',
                    vote === i ? 'border-primary/60 bg-primary/15' : 'border-border hover:bg-secondary/60',
                  )}
                >
                  {vote !== null ? (
                    <span
                      aria-hidden
                      className="absolute inset-y-0 left-0 bg-primary/20"
                      style={{ width: `${pct}%` }}
                    />
                  ) : null}
                  <span className="relative flex justify-between gap-2">
                    <span>{option}</span>
                    {vote !== null ? <span className="tabular-nums text-muted-foreground">{pct}%</span> : null}
                  </span>
                </button>
              )
            })}
          </div>
        ) : null}
      </div>

      <ul
        ref={listRef}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="flex h-72 flex-col gap-1.5 overflow-y-auto px-3 py-2 text-sm lg:h-[26rem]"
      >
        <li aria-hidden className="mt-auto" />
        {error && messages.length === 0 ? (
          <li className="text-xs text-muted-foreground">Chat is quiet right now. Sign in to start the conversation.</li>
        ) : null}
        {!error && messages.length === 0 ? <li className="text-xs text-muted-foreground">No messages yet. Say hi.</li> : null}
        {messages.map((m) => {
          const raid = m.body.startsWith('/raid ')
          return (
            <li key={m.id} className="group text-pretty break-words">
              {raid ? (
                <span className="text-xs font-semibold text-accent">
                  🚀 Raid incoming: {m.body.slice(6).trim() || 'a friend channel'}
                </span>
              ) : (
                <>
                  <RankBadge tier={badgeFor(m.name)} className="mr-1.5 scale-90 align-middle" />
                  <span className={cn('mr-1.5 font-bold', m.isBroadcaster ? 'text-primary' : 'text-foreground')}>
                    {m.name}
                    {m.isBroadcaster ? (
                      <span className="ml-1 rounded bg-primary px-1 py-0.5 text-[10px] font-bold text-primary-foreground">HOST</span>
                    ) : null}
                    {m.isOracle ? (
                      <span className="ml-1 rounded bg-gold px-1 py-0.5 text-[10px] font-bold text-black">DAILY CLOUT ORACLE</span>
                    ) : null}
                  </span>
                  <span>{renderBody(m.body)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPinned(m.body)
                      setPinnedId(m.id)
                    }}
                    aria-label="Pin this message"
                    title="Pin message"
                    className="ml-1.5 inline-flex align-middle text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <Pin className="size-3" aria-hidden />
                  </button>
                </>
              )}
              {pinnedId === m.id ? <span className="sr-only">Pinned</span> : null}
            </li>
          )
        })}
      </ul>

      <form onSubmit={send} className="flex flex-col gap-1.5 border-t border-border p-2">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Insert emote">
          {EMOTES.map((e) => (
            <button
              key={e.token}
              type="button"
              title={e.label}
              onClick={() => setValue((v) => `${v}${v.endsWith(' ') || !v ? '' : ' '}${e.token} `)}
              className="rounded-md border border-border px-1.5 py-0.5 text-base hover:bg-secondary"
            >
              {e.emoji}
            </button>
          ))}
          <span className="ml-auto self-center text-[10px] text-muted-foreground">/raid name to raid</span>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            value={value}
            onChange={(e) => setValue(e.target.value)}
            maxLength={500}
            placeholder="Send a message"
            aria-label="Chat message"
            className="h-9 min-w-0 flex-1 rounded-lg border border-input bg-secondary/60 px-3 text-sm placeholder:text-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !value.trim()}
            className="inline-flex h-9 items-center gap-1 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            <Send className="size-3.5" aria-hidden />
            Send
          </button>
        </div>
        {sendError ? (
          <p role="alert" className="text-xs text-destructive">
            {sendError}{' '}
            <Link href="/sign-in" className="font-medium text-accent underline">
              Sign in
            </Link>
          </p>
        ) : null}
      </form>
    </section>
  )
}

/** Small helper used by the theater to show the coin art without breaking on missing files. */
export function CoinArt() {
  const [missing, setMissing] = useState(false)
  if (missing) return <Plus className="size-5 text-gold" aria-hidden />
  return (
    <Image
      src="/images/cloutbucks-coins.jpg"
      alt="CloutBucks coins"
      width={40}
      height={40}
      className="size-10 rounded-lg object-cover"
      onError={() => setMissing(true)}
    />
  )
}
