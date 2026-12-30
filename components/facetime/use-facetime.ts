'use client'

import { useSyncExternalStore } from 'react'
import { faceTimeController, type FaceTimeState } from '@/components/facetime/facetime-controller'

/** Subscribes a component to the tab-wide FaceTime call state. */
export function useFaceTimeState(): FaceTimeState {
  return useSyncExternalStore(faceTimeController.subscribe, faceTimeController.getSnapshot, faceTimeController.getServerSnapshot)
}
