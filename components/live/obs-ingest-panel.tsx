'use client'

import { useState } from 'react'
import { Check, Copy, Eye, EyeOff, Loader2, Radio } from 'lucide-react'
import { cn } from '@/lib/utils'

type Ingest = {
  streamKey: string
  ingest: { rtmp: string | null; rtmpServer: string | null; whip: string | null; whipBearerToken: string }
  playback: { hls: string | null }
}

function CopyField({ label, value, secret }: { label: string; value: string; secret?: boolean }) {
  const [shown, setShown] = useState(!secret)
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setShown(true)
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-zinc-200">{label}</span>
      <div className="flex items-center gap-1.5">
        <input
          readOnly
          aria-label={label}
          type={shown ? 'text' : 'password'}
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="h-10 min-w-0 flex-1 rounded-lg bg-black/50 px-3 font-mono text-xs text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        />
        {secret ? (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? `Hide ${label}` : `Show ${label}`}
            className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
          >
            {shown ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={`Copy ${label}`}
          className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
        >
          {copied ? <Check className="size-4 text-emerald-300" aria-hidden /> : <Copy className="size-4" aria-hidden />}
        </button>
      </div>
    </div>
  )
}

/** OBS / Streamlabs ingest: fetches the caller's persistent stream key and RTMP server from /api/streams/session. */
export function ObsIngestPanel() {
  const [data, setData] = useState<Ingest | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch('/api/streams/session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
      const json = (await res.json().catch(() => null)) as (Ingest & { error?: string }) | null
      if (!res.ok || !json?.streamKey) {
        setError(typeof json?.error === 'string' ? json.error : 'Could not create your stream key. Try again shortly.')
        return
      }
      setData(json)
    } catch {
      setError('Could not reach the server. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const server = data?.ingest.rtmpServer ?? null
  const key = data ? `${data.streamKey}?token=${data.ingest.whipBearerToken}` : ''

  return (
    <div className="flex flex-col gap-3">
      <p className="text-pretty text-xs text-zinc-300">
        Stream from OBS, Streamlabs or a console with RTMP. Your key stays yours: opening this panel again issues a new token
        and the old one stops working.
      </p>
      {data && server ? (
        <>
          <CopyField label="Server" value={server} />
          <CopyField label="Stream key" value={key} secret />
          <p className="text-pretty text-xs text-zinc-400">
            In OBS choose Settings, then Stream, set Service to Custom, and paste the server and stream key.
          </p>
        </>
      ) : data ? (
        <p role="alert" className="text-pretty text-xs text-amber-200">
          RTMP ingest is not available on this deployment yet. Use Native Screen Share instead.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-pretty text-xs text-amber-200">
          {error}
        </p>
      ) : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void load()}
        className={cn(
          'flex h-12 items-center justify-center gap-2 rounded-full text-sm font-bold focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none disabled:opacity-60',
          data ? 'border border-white/25 bg-white/10 text-white' : 'bg-primary text-primary-foreground',
        )}
      >
        {busy ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Radio className="size-5" aria-hidden />}
        {busy ? 'Working…' : data ? 'Regenerate stream key' : 'Get my stream key'}
      </button>
    </div>
  )
}
