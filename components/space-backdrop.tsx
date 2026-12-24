import { GalaxyCanvas } from "@/components/galaxy-canvas";

/** Fixed galaxy backdrop painted behind every page of the site. */
export function SpaceBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <GalaxyCanvas />
      <div className="space-vignette absolute inset-0" />
    </div>
  );
}
