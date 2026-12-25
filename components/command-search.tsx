'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import useSWR from 'swr'
import { Gamepad2, Radio, Search, Swords, Trophy, UserRound, Users, Video } from 'lucide-react'
import type { SearchHit } from '@/app/api/search/route'
import { LiveBadge } from '@/components/live-badge'
import { PlayerAvatar } from '@/components/player-avatar'
import { RankBadge } from '@/components/rank-badge'
import { cn } from '@/lib/utils'

type Entry = {
  id: string
  title: string
  subtitle?: string
  href: string
  icon: typeof Search
  player?: SearchHit['player']
  squad?: SearchHit['squad']
}

const QUICK_LINKS: Entry[] = [
  { id: 'quick-matchmaking', title: 'Matchmaking', subtitle: 'Queue for a ranked match', href: '/matchmaking', icon: Swords },
  { id: 'quick-go-live', title: 'Go Live Studio', subtitle: 'Start broadcasting', href: '/go-live', icon: Video },
  { id: 'quick-lounges', title: 'Game Lounges', subtitle: 'Find a lobby', href: '/lounges', icon: Gamepad2 },
  { id: 'quick-leaderboards', title: '7-Tier Leaderboards', subtitle: 'See who is climbing', href: '/leaderboards', icon: Trophy },
]

const KIND_META: Record<SearchHit['kind'], { label: string; icon: typeof Search }> = {
  player: { label: 'Players', icon: UserRound },
  squad: { label: 'Squads', icon: Users },
  match: { label: 'Live matches', icon: Radio },
  lobby: { label: 'Lobbies', icon: Gamepad2 },
}

async function fetchHits(url: string): Promise<{ hits: SearchHit[] }> {
  const res = await fetch(url)
  if (!res.ok) throw new Error('Search failed')
  return res.json()
}

export function CommandSearch() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listId = useId()

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((v) => !v)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query.trim()), 200)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (!open) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    inputRef.current?.focus()
    const trigger = triggerRef.current
    return () => {
      document.body.style.overflow = overflow
      trigger?.focus()
    }
  }, [open])

  const [liveOnly, setLiveOnly] = useState(false)
  const searching = liveOnly || debounced.length >= 2
  const searchUrl = liveOnly ? `/api/search?live=1&q=${encodeURIComponent(debounced)}` : `/api/search?q=${encodeURIComponent(debounced)}`
  const { data, isLoading } = useSWR(open && searching ? searchUrl : null, fetchHits, {
    keepPreviousData: false,
    refreshInterval: liveOnly ? 15000 : 0,
  })

  const sections = useMemo(() => {
    if (!searching) return [{ label: 'Quick jumps', entries: QUICK_LINKS }]
    const hits = data?.hits ?? []
    return (['player', 'squad', 'match', 'lobby'] as const)
      .map((kind) => ({
        label: KIND_META[kind].label,
        entries: hits
          .filter((h) => h.kind === kind)
          .map(
            (h): Entry => ({
              id: h.id,
              title: h.title,
              subtitle: h.subtitle,
              href: h.href,
              icon: KIND_META[kind].icon,
              player: h.player,
              squad: h.squad,
            }),
          ),
      }))
      .filter((s) => s.entries.length > 0)
  }, [searching, data])

  const flat = sections.flatMap((s) => s.entries)
  const activeIndex = Math.min(active, Math.max(flat.length - 1, 0))

  function close() {
    setOpen(false)
    setQuery('')
    setDebounced('')
    setActive(0)
    setLiveOnly(false)
  }

  function go(entry: Entry) {
    close()
    router.push(entry.href)
  }

  function onInputKey(event: React.KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return
    if (event.key === 'Escape') close()
    else if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((activeIndex + 1) % Math.max(flat.length, 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((activeIndex - 1 + flat.length) % Math.max(flat.length, 1))
    } else if (event.key === 'Enter' && flat[activeIndex]) {
      event.preventDefault()
      go(flat[activeIndex])
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:w-full sm:max-w-md"
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="hidden flex-1 truncate text-left sm:block">Search players, squads, live matches, lobbies</span>
        <kbd className="ml-auto hidden rounded-md border border-white/15 bg-black/30 px-1.5 py-0.5 font-mono text-[11px] sm:block">⌘K</kbd>
        <span className="sr-only sm:hidden">Search (Command K)</span>
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
              <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" aria-hidden="true" onClick={close} />
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Search"
                className="glass-card relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-[#0b0d1e]/95 shadow-2xl"
              >
                <div className="flex items-center gap-3 border-b border-white/10 px-4">
                  <Search className="size-4 shrink-0 text-accent" aria-hidden="true" />
                  <input
                    ref={inputRef}
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value)
                      setActive(0)
                    }}
                    onKeyDown={onInputKey}
                    role="combobox"
                    aria-expanded="true"
                    aria-controls={listId}
                    aria-activedescendant={flat[activeIndex] ? `${listId}-${flat[activeIndex].id}` : undefined}
                    aria-label="Search players, squads, live matches and lobbies"
                    placeholder="Search players, squads, matches, lobbies"
                    autoComplete="off"
                    className="h-14 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
                  />
                  <kbd className="rounded-md border border-white/15 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">Esc</kbd>
                </div>
                <div className="flex items-center gap-2 border-b border-white/10 px-4 py-2">
                  <button
                    type="button"
                    aria-pressed={liveOnly}
                    onClick={() => {
                      setLiveOnly((v) => !v)
                      setActive(0)
                    }}
                    className={cn(
                      'flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
                      liveOnly
                        ? 'border-destructive/60 bg-destructive/20 text-foreground'
                        : 'border-white/15 text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span className={cn('size-2 rounded-full bg-destructive', liveOnly && 'animate-pulse')} aria-hidden="true" />
                    Live Now
                  </button>
                  <span className="text-xs text-muted-foreground">
                    {liveOnly ? 'Showing everyone streaming right now' : 'Filter to players who are live'}
                  </span>
                </div>
                <div id={listId} role="listbox" aria-label="Results" className="overflow-y-auto p-2">
                  {sections.map((section) => (
                    <div key={section.label} role="group" aria-label={section.label} className="py-1">
                      <p className="px-3 py-1.5 font-display text-[11px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">
                        {section.label}
                      </p>
                      {section.entries.map((entry) => {
                        const index = flat.indexOf(entry)
                        const Icon = entry.icon
                        return (
                          <div
                            key={entry.id}
                            id={`${listId}-${entry.id}`}
                            role="option"
                            aria-selected={index === activeIndex}
                            onMouseMove={() => setActive(index)}
                            onClick={() => go(entry)}
                            className={cn(
                              'flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5',
                              index === activeIndex && 'bg-primary/20 ring-1 ring-primary/50',
                            )}
                          >
                            {entry.player ? (
                              <PlayerAvatar avatar={entry.player.avatar} tag={entry.title} className="size-9 shrink-0 rounded-lg text-xs" />
                            ) : (
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-accent">
                                <Icon className="size-4" aria-hidden="true" />
                              </span>
                            )}
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="truncate text-sm font-medium">{entry.title}</span>
                                {entry.player ? <RankBadge tier={entry.player.tier} className="shrink-0 text-[10px]" /> : null}
                              </span>
                              {entry.squad ? (
                                <>
                                  <span className="block truncate text-xs text-muted-foreground">
                                    [{entry.squad.tag}] · {entry.squad.memberCount}/{entry.squad.maxSize} members · Captain {entry.squad.captain}
                                  </span>
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {entry.squad.tier} · {entry.squad.wins}W / {entry.squad.losses}L
                                  </span>
                                </>
                              ) : entry.subtitle ? (
                                <span className="block truncate text-xs text-muted-foreground">{entry.subtitle}</span>
                              ) : null}
                            </span>
                            {entry.squad ? (
                              <span className="flex shrink-0 gap-1.5">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    go(entry)
                                  }}
                                  className="rounded-full border border-white/15 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                                >
                                  View
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    close()
                                    router.push(`/squads?q=${encodeURIComponent(entry.title)}#join`)
                                  }}
                                  className="rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                                >
                                  {entry.squad.open ? 'Request to join' : 'Challenge'}
                                </button>
                              </span>
                            ) : null}
                            {entry.player?.live ? (
                              <button
                                type="button"
                                aria-label={`Watch ${entry.title} live`}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  close()
                                  router.push(entry.player?.liveHref ?? entry.href)
                                }}
                                className="shrink-0 rounded-full focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                              >
                                <LiveBadge viewers={entry.player.viewers} />
                              </button>
                            ) : null}
                          </div>
                        )
                      })}
                    </div>
                  ))}
                  {searching && !isLoading && flat.length === 0 ? (
                    <p className="px-3 py-8 text-center text-sm text-muted-foreground">{`No players, squads, matches or lobbies match "${debounced}".`}</p>
                  ) : null}
                  {searching && isLoading && flat.length === 0 ? (
                    <p role="status" className="px-3 py-8 text-center text-sm text-muted-foreground">
                      Searching the galaxy…
                    </p>
                  ) : null}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}
