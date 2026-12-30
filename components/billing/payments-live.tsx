import { Orbit, ShieldCheck, Sparkles } from 'lucide-react'

/** Shown above the passes when the full billing dashboard is not available for the account. */
export function PaymentsLive() {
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
      <h2 className="mt-4 font-display text-xl font-bold text-balance">Payments are live</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-pretty text-muted-foreground">
        Secure checkout is open. Choose a pass below and your access unlocks as soon as the payment goes through.
      </p>
      <ul className="mt-5 flex flex-wrap items-center justify-center gap-2 text-xs">
        <li className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1">
          <ShieldCheck className="size-3.5 text-cyan-300" aria-hidden="true" /> Secured by Stripe
        </li>
        <li className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1">
          <Sparkles className="size-3.5 text-cyan-300" aria-hidden="true" /> Live payments
        </li>
      </ul>
    </section>
  )
}
