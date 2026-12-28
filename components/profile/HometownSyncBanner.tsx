'use client'

import React, { useEffect } from 'react'
import Link from 'next/link'
import { MapPin } from 'lucide-react'
import { useProfile } from '@/lib/profile-client'

/**
 * HOME TURF banner for Schedule a Match. Reads the saved City, State from the shared profile state, so a
 * change saved on the Profile page appears here at once without a reload.
 */
export default function HometownSyncBanner({
  userId,
  onHometownLoaded,
}: {
  userId?: string
  onHometownLoaded?: (hometown: string) => void
}) {
  const { profile, hometown, isLoading, error } = useProfile()

  useEffect(() => {
    if (!isLoading && !error) onHometownLoaded?.(hometown)
  }, [hometown, isLoading, error, onHometownLoaded])

  if (!userId) return null

  if (isLoading && !profile) {
    return (
      <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs text-slate-400">
        Syncing profile hometown...
      </div>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/25 bg-[#090d16] px-4 py-2.5 text-xs">
      <div className="flex min-w-0 items-center gap-2">
        <MapPin className="size-4 shrink-0 text-cyan-400" aria-hidden="true" />
        <span className="font-bold tracking-wider text-slate-400 uppercase">Home Turf:</span>
        {hometown ? (
          <span className="truncate font-extrabold text-emerald-400">{hometown}</span>
        ) : (
          <span className="font-semibold text-amber-300">Add your City and State in Profile</span>
        )}
      </div>

      <Link
        href="/profile"
        className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-1 font-extrabold text-cyan-200 transition hover:bg-cyan-500/25"
      >
        {hometown ? 'Edit in Profile' : 'Set Hometown in Profile →'}
      </Link>
    </div>
  )
}
