import { GalaxyCanvas } from '@/components/galaxy-canvas'
import { PlanetField } from '@/components/planet-field'
import { SpaceInteractions } from '@/components/space-interactions'

export function SpaceBackdrop() {
  return (
    <>
      <SpaceInteractions />
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-background">
        <GalaxyCanvas />
        <PlanetField />
        <div className="space-vignette absolute inset-0" />
      </div>
    </>
  )
}
