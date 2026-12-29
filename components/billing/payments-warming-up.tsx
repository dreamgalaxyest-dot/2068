import { Orbit, ShieldCheck, Sparkles } from 'lucide-react'

/** Friendly replacement for the raw "Billing is unavailable" error. */
export function PaymentsWarmingUp() {
  return (
    <section
      aria-label="Payments status"
      className="relative overflow-hidden rounded-3xl border border-accent/30 bg-gradient-to-br from-[#14123a] via-[#0b1030] to-[#0a1a2e] p-6 text-center"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/70 to-transparent"
      />
      <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-accent/40 bg-black/30 shadow-[0_0_30px_rgba(103,232,249,0.25)]">
        <Orbit className="size-7 animate-[spin_14s_linear_infinite] text-cyan-300" aria-hidden="true" />
      </div>
      <h2 className="mt-4 font-display text-xl font-bold text-balance">Payments are docking soon</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-pretty text-muted-foreground">
        Our secure checkout is finishing its final orbit. Passes and CloutBucks will unlock here the moment it lands.
        Nothing is charged until then.
      </p>
      <ul className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs">
        <li className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1">
          <ShieldCheck className="size-3.5 text-cyan-300" aria-hidden="true" /> Secured by Stripe
        </li>
        <li className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1">
          <Sparkles className="size-3.5 text-cyan-300" aria-hidden="true" /> No charges yet
        </li>
      </ul>
    </section>
  )
}
