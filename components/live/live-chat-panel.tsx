'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import useSWR from 'swr'
import { MessageCircle, Send } from 'lucide-react'

type Message = { id: number; name: string; body: string; isBroadcaster: boolean; createdAt: string }

const fetcher = (url: string) =>
  fetch(url).then((r) => (r.ok ? (r.json() as Promise<{ messages: Message[] }>) : Promise.reject(new Error('chat'))))

/** Real chat for a live room, backed by the database. Everyone can read; signed-in viewers can post. */
export function LiveChatPanel({ roomId, signedIn, className }: { roomId: string; signedIn: boolean; className?: string }) {
  const { data, mutate } = useSWR(`/api/live-chat/${encodeURIComponent(roomId)}`, fetcher, {
    refreshInterval: 2500,
    revalidateOnFocus: true,
  })
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  const stickRef = useRef(true)
  const messages = data?.messages ?? []
  const lastId = messages[messages.length - 1]?.id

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
    const res = await fetch(`/api/live-chat/${encodeURIComponent(roomId)}`, {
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

  return (
    <section aria-label="Live chat" className={`flex min-h-0 flex-col rounded-xl border border-border bg-card ${className ?? ''}`}>
      <h2 className="flex items-center gap-2 border-b border-border px-3 py-2 text-sm font-semibold">
        <MessageCircle className="size-4 text-primary" aria-hidden />
        Live chat
      </h2>
      <ul
        ref={listRef}
        aria-live="polite"
        onScroll={(e) => {
          const el = e.currentTarget
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
        className="flex h-72 flex-col gap-1.5 overflow-y-auto px-3 py-2 text-sm"
      >
        <li aria-hidden className="mt-auto" />
        {messages.length === 0 ? <li className="text-xs text-muted-foreground">No messages yet. Say hi.</li> : null}
        {messages.map((m) => (
          <li key={m.id} className="text-pretty break-words">
            <span className={`mr-1.5 font-bold ${m.isBroadcaster ? 'text-primary' : 'text-foreground'}`}>
              {m.name}
              {m.isBroadcaster ? <span className="ml-1 rounded bg-primary px-1 py-0.5 text-[10px] font-bold text-primary-foreground">HOST</span> : null}
            </span>
            {m.body}
          </li>
        ))}
      </ul>
      {signedIn ? (
        <form onSubmit={send} className="flex flex-col gap-1 border-t border-border p-2">
          <div className="flex items-center gap-2">
            <label htmlFor={`chat-${roomId}`} className="sr-only">Chat message</label>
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
          {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
        </form>
      ) : (
        <p className="border-t border-border p-3 text-xs text-muted-foreground">
          <Link href={`/sign-in?next=/live/${roomId}`} className="font-semibold text-foreground underline underline-offset-4">Sign in</Link> to chat.
        </p>
      )}
    </section>
  )
}
