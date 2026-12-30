'use client'

import { useEffect, type ReactNode } from 'react'
import { faceTimeController } from '@/components/facetime/facetime-controller'
import { FaceTimeLayer } from '@/components/facetime/facetime-layer'

export type FaceTimeViewer = { userId: string; tag: string; avatar: string }

/**
 * Keeps Friend FaceTime alive across page navigation: one background poller for incoming calls plus the
 * call layer (incoming, outgoing, active, minimized). Only mounted for signed-in users.
 */
export function FaceTimeProvider({ viewer, children }: { viewer: FaceTimeViewer; children: ReactNode }) {
  useEffect(() => {
    faceTimeController.start(viewer.userId)
    // The call layer lives for the whole signed-in session; it is not stopped on route changes.
    return () => faceTimeController.stop()
  }, [viewer.userId])

  return (
    <>
      {children}
      <FaceTimeLayer />
    </>
  )
}
