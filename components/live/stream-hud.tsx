'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowDown, Flame, Pause, Send, Star, Users } from 'lucide-react'

const glass = 'bg-black/40 backdrop-blur-md text-white'

export function SrPill({ player, rating }: { player: string; rating: number }) {
  return (
    <div className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 ${glass}`}>
      <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
        {player[0]}
      </span>
      <span className="text-sm font-semibold">{player}</span>
      <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-bold tabular-nums">SR {rating}</span>
    </div>
  )
}

const BR_ITEMS = ['+12 BR from Mika', '+5 BR from Jo', '+40 BR from Dee', '+8 BR from Ravi', '+25 BR from Ana']

export function BrTicker() {
  const [i, setI] = useState(0)
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (paused) return
    const t = setInterval(() => setI((n) => (n + 1) % BR_ITEMS.length), 2500)
    return () => clearInterval(t)
  }, [paused])
  return (
    <button
      type="button"
      onClick={() => setPaused((p) => !p)}
      aria-pressed={paused}
      aria-label={paused ? 'Resume bragging rights ticker' : 'Pause bragging rights ticker'}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${glass}`}
    >
      <Flame className="size-3.5 text-primary" aria-hidden />
      <span key={i} aria-live={paused ? 'off' : 'polite'} className="animate-in fade-in slide-in-from-bottom-1 duration-300">{BR_ITEMS[i]}</span>
      {paused ? <Pause className="size-3.5 text-white/70" aria-hidden /> : null}
    </button>
  )
}

export function BackerProgress({ backers, goal }: { backers: number; goal: number }) {
  const pct = Math.min(100, Math.round((backers / goal) * 100))
  return (
    <div className={`w-full rounded-2xl px-3 py-2 ${glass}`}>
      <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
        <span className="flex items-center gap-1"><Users className="size-3.5" aria-hidden />Backers</span>
        <span className="tabular-nums">{backers} / {goal}</span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={backers}
        aria-label="Backers progress"
        className="h-2 overflow-hidden rounded-full bg-white/20"
      >
        <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

type Msg = { id: number; user: string; text: string }
const SEED = [
  ['Mika', 'that flick was insane'],
  ['Jo', 'backing this run'],
  ['Dee', 'CloutBook sent'],
  ['Ravi', 'GG next round'],
  ['Ana', 'SR climbing fast'],
]

const CHAT_HISTORY = 60

/**
 * Chat that a viewer can hold or scroll back through. Touching the list, or scrolling up from the bottom,
 * pauses auto-follow so a message stays put while it is being read; the Resume pill (or scrolling back
 * to the bottom) starts following new messages again.
 */
export function ChatFeed({ extra, onUserClick }: { extra: Msg[]; onUserClick?: (user: string) => void }) {
  const [seeded, setSeeded] = useState<Msg[]>([])
  const [holding, setHolding] = useState(false)
  const [scrolledUp, setScrolledUp] = useState(false)
  const n = useRef(0)
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const t = setInterval(() => {
      const [user, text] = SEED[n.current % SEED.length]
      setSeeded((m) => [...m.slice(-(CHAT_HISTORY - 1)), { id: n.current++, user, text }])
    }, 1800)
    return () => clearInterval(t)
  }, [])
  const all = [...seeded, ...extra].sort((a, b) => a.id - b.id).slice(-CHAT_HISTORY)
  const paused = holding || scrolledUp

  const latestId = all[all.length - 1]?.id
  useEffect(() => {
    const list = listRef.current
    if (list && !paused) list.scrollTop = list.scrollHeight
  }, [latestId, paused])

  function resume() {
    setHolding(false)
    setScrolledUp(false)
    const list = listRef.current
    if (list) list.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }

  return (
    <div data-no-swipe className="relative">
      <ul
        ref={listRef}
        tabIndex={0}
        aria-label="Live chat. Touch to hold, scroll to read earlier messages."
        onPointerDown={() => setHolding(true)}
        onPointerUp={() => setHolding(false)}
        onPointerCancel={() => setHolding(false)}
        onScroll={(e) => {
          const el = e.currentTarget
          setScrolledUp(el.scrollHeight - el.scrollTop - el.clientHeight > 24)
        }}
        className="flex max-h-[220px] touch-pan-y flex-col gap-1.5 overflow-y-auto overscroll-contain [mask-image:linear-gradient(to_top,black_60%,transparent)] focus-visible:outline-none"
      >
        <li aria-hidden className="mt-auto" />
        {all.map((m) => (
          <li key={m.id} className={`w-fit max-w-[80%] animate-in fade-in slide-in-from-bottom-2 rounded-2xl px-3 py-1.5 text-sm select-text ${glass}`}>
            {onUserClick && m.user !== 'You' ? (
              <button
                type="button"
                onClick={() => onUserClick(m.user)}
                aria-label={`View ${m.user}'s profile`}
                className="mr-1.5 cursor-pointer rounded font-bold text-primary underline-offset-2 hover:underline active:bg-white/20"
              >
                {m.user}
              </button>
            ) : (
              <span className="mr-1.5 font-bold text-primary">{m.user}</span>
            )}
            {m.text}
          </li>
        ))}
      </ul>
      {scrolledUp ? (
        <button
          type="button"
          onClick={resume}
          className="absolute right-0 bottom-0 flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground"
        >
          <ArrowDown className="size-3.5" aria-hidden />
          Resume
        </button>
      ) : null}
    </div>
  )
}

export function BottomBar({
  onSend,
  onBack,
  backed,
}: {
  onSend: (text: string) => void
  onBack: () => void
  backed: boolean
}) {
  const [value, setValue] = useState('')
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!value.trim()) return
        onSend(value.trim().slice(0, 140))
        setValue('')
      }}
    >
      <label htmlFor="clout" className="sr-only">Send a CloutBook recognition</label>
      <input
        id="clout"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={140}
        placeholder="Send #CloutBook recognition"
        className={`min-w-0 flex-1 rounded-full px-4 py-3 text-sm placeholder:text-white/60 outline-none focus-visible:ring-2 focus-visible:ring-primary ${glass}`}
      />
      <button type="submit" aria-label="Send CloutBook" className={`flex size-11 shrink-0 items-center justify-center rounded-full ${glass}`}>
        <Send className="size-5" />
      </button>
      <button
        type="button"
        onClick={onBack}
        disabled={backed}
        className="flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-60"
      >
        <Star className="size-4" aria-hidden />
        {backed ? 'Backed' : 'Back'}
      </button>
    </form>
  )
}
