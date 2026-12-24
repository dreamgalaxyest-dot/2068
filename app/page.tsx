import Image from "next/image";
import Link from "next/link";
import {
  Coins,
  Crown,
  Landmark,
  Radar,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
} from "lucide-react";

import {
  OFFICIAL_TIERS,
  QUOTA_HIGHER_TIER_BACKS,
  QUOTA_TOTAL_CENTS,
  QUOTA_UNIQUE_PLAYERS,
  formatTierMinimum,
} from "@/lib/tiers";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const dailyQuotaTotal = usd.format(QUOTA_TOTAL_CENTS / 100);

const ARENA_FEATURES = [
  {
    icon: Swords,
    title: "Backed matches",
    copy: "Every arena match has real stakes: backers put CloutBucks behind the competitors they believe in.",
  },
  {
    icon: Trophy,
    title: "Live brackets",
    copy: "Follow the bracket as it plays out, from opening rounds to the final on stream.",
  },
  {
    icon: Radar,
    title: "Ranked matchmaking",
    copy: "Queue into ranked matches and get matched against competitors at your tier.",
  },
  {
    icon: Landmark,
    title: "CloutBook ledger",
    copy: "Wallets, backs, and payouts are tracked in one transparent ledger you can inspect anytime.",
  },
];

const STEPS = [
  {
    icon: Users,
    title: "Create your account",
    copy: "Pick a gamer tag and join the galaxy. It takes less than a minute.",
  },
  {
    icon: Coins,
    title: "Back or compete",
    copy: "Back players with CloutBucks or step into the ranked queue yourself.",
  },
  {
    icon: Crown,
    title: "Climb the ladder",
    copy: "Win matches, earn payouts, and work your way from Bronze to Supernova.",
  },
];

export default function HomePage() {
  return (
    <div className="flex flex-col gap-14 md:gap-20">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-white/10">
        <Image
          src="/images/galaxy-arena.png"
          alt=""
          fill
          priority
          sizes="(max-width: 1280px) 100vw, 1200px"
          className="object-cover opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#05060d] via-[#05060d]/85 to-[#05060d]/30" />
        <div className="relative flex flex-col gap-6 px-6 py-14 sm:px-10 md:py-20 lg:max-w-3xl">
          <p className="font-display text-xs font-semibold uppercase tracking-[0.3em] text-accent">
            The Cosmic Arena
          </p>
          <h1 className="text-balance font-display text-4xl leading-tight font-bold text-white sm:text-5xl lg:text-6xl">
            Enter the universe where every match has something on the line
          </h1>
          <p className="max-w-xl text-pretty text-base leading-relaxed text-zinc-300 sm:text-lg">
            DreamGalaxyEST puts real stakes behind competitive gaming: back players with CloutBucks,
            climb seven ranked tiers, and watch the brackets play out live.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/sign-up" className="neon-btn !min-h-12 !px-6 !text-sm">
              Create your account
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex min-h-12 items-center rounded-full border border-white/20 px-6 text-sm font-semibold text-white transition-colors hover:border-white/40"
            >
              Sign in
            </Link>
          </div>
          <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-xs font-medium text-zinc-400">
            <li className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-accent" aria-hidden="true" /> 7 ranked tiers
            </li>
            <li className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-accent" aria-hidden="true" /> Backed match purses
            </li>
            <li className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-accent" aria-hidden="true" /> Transparent CloutBook ledger
            </li>
          </ul>
        </div>
      </section>

      {/* Arena */}
      <section id="arena" aria-labelledby="arena-heading" className="flex scroll-mt-24 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p className="font-display text-xs font-semibold uppercase tracking-[0.3em] text-accent">
            Inside the arena
          </p>
          <h2 id="arena-heading" className="font-display text-3xl font-bold text-white sm:text-4xl">
            Built for competitors and the people who back them
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {ARENA_FEATURES.map((feature) => (
            <article key={feature.title} className="glass-card flex flex-col gap-3 p-5">
              <span className="flex size-10 items-center justify-center rounded-xl border border-white/10 bg-white/5">
                <feature.icon className="size-5 text-accent" aria-hidden="true" />
              </span>
              <h3 className="font-display text-lg font-semibold text-white">{feature.title}</h3>
              <p className="text-sm leading-relaxed text-zinc-400">{feature.copy}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Ranks */}
      <section id="ranks" aria-labelledby="ranks-heading" className="flex scroll-mt-24 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p className="font-display text-xs font-semibold uppercase tracking-[0.3em] text-accent">
            The rank ladder
          </p>
          <h2 id="ranks-heading" className="font-display text-3xl font-bold text-white sm:text-4xl">
            Seven tiers, from Bronze to Supernova
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
            Each tier sets the minimum a backer may put behind a competitor at that level. Win
            matches to climb, and better backs unlock as you rise.
          </p>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {OFFICIAL_TIERS.map((tier) => (
            <li key={tier.tier} className="glass-card flex flex-col gap-2 p-4">
              <span className="font-display text-xs font-semibold uppercase tracking-widest text-zinc-500">
                Tier {tier.rank}
              </span>
              <span className="font-display text-lg font-bold text-white">{tier.tier}</span>
              <span className="text-xs text-zinc-400">
                Minimum back <strong className="text-accent">{formatTierMinimum(tier.tier)}</strong>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {/* Matchmaking */}
      <section
        id="matchmaking"
        aria-labelledby="matchmaking-heading"
        className="grid scroll-mt-24 gap-4 lg:grid-cols-2"
      >
        <div className="flex flex-col gap-4">
          <p className="font-display text-xs font-semibold uppercase tracking-[0.3em] text-accent">
            Matchmaking
          </p>
          <h2 id="matchmaking-heading" className="font-display text-3xl font-bold text-white sm:text-4xl">
            How the queue works
          </h2>
          <p className="text-sm leading-relaxed text-zinc-400">
            Step into the ranked queue, and the arena matches you with opponents at your tier. When
            both sides are ready, the match opens and the backs go on the line.
          </p>
          <div className="glass-card flex flex-col gap-3 p-5">
            <h3 className="flex items-center gap-2 font-display text-base font-semibold text-white">
              <Coins className="size-4 text-accent" aria-hidden="true" /> Daily backing quota
            </h3>
            <p className="text-sm leading-relaxed text-zinc-400">
              Backers can back up to{" "}
              <strong className="text-white">{QUOTA_UNIQUE_PLAYERS} unique players</strong> or{" "}
              <strong className="text-white">{dailyQuotaTotal}</strong> in total per day, whichever
              comes first — and at least{" "}
              <strong className="text-white">
                {QUOTA_HIGHER_TIER_BACKS} of those backs must be a higher
              </strong>{" "}
              rank than the one you are climbing from.
            </p>
          </div>
        </div>

        <div className="glass-card relative flex min-h-64 flex-col items-center justify-center gap-4 overflow-hidden p-6">
          <div aria-hidden="true" className="absolute inset-0 opacity-40 [background:radial-gradient(circle_at_center,var(--glow-accent),transparent_65%)]" />
          <span className="relative flex size-28 items-center justify-center rounded-full border border-accent/40">
            <span className="flex size-20 items-center justify-center rounded-full border border-accent/30">
              <Radar className="size-8 text-accent" aria-hidden="true" />
            </span>
          </span>
          <p className="relative text-center text-sm text-zinc-300">
            The queue is where competitors find their next match.
          </p>
          <Link href="/sign-up" className="neon-btn relative !min-h-10 !px-5 !text-xs">
            Join the queue
          </Link>
        </div>
      </section>

      {/* CloutBook */}
      <section id="cloutbook" aria-labelledby="cloutbook-heading" className="flex scroll-mt-24 flex-col gap-6">
        <div className="flex flex-col gap-2">
          <p className="font-display text-xs font-semibold uppercase tracking-[0.3em] text-accent">
            CloutBook
          </p>
          <h2 id="cloutbook-heading" className="font-display text-3xl font-bold text-white sm:text-4xl">
            Every CloutBuck accounted for
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
            Your wallet, your backs, and your payouts live in one ledger. See exactly where your
            CloutBucks go and what your reputation looks like across the arena.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {STEPS.map((step, index) => (
            <article key={step.title} className="glass-card flex flex-col gap-3 p-5">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-full border border-white/10 bg-white/5 font-display text-sm font-bold text-accent">
                  {index + 1}
                </span>
                <step.icon className="size-5 text-zinc-400" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-semibold text-white">{step.title}</h3>
              <p className="text-sm leading-relaxed text-zinc-400">{step.copy}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Closing CTA */}
      <section className="glass-card flex flex-col items-center gap-4 px-6 py-12 text-center">
        <h2 className="text-balance font-display text-3xl font-bold text-white sm:text-4xl">
          Ready to take your place in the galaxy?
        </h2>
        <p className="max-w-xl text-pretty text-sm leading-relaxed text-zinc-400 sm:text-base">
          Join DreamGalaxyEST today and start climbing the ranks in the Cosmic Arena.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link href="/sign-up" className="neon-btn !min-h-11 !px-6 !text-sm">
            Create your account
          </Link>
          <Link
            href="/sign-in"
            className="inline-flex min-h-11 items-center rounded-full border border-white/20 px-6 text-sm font-semibold text-white transition-colors hover:border-white/40"
          >
            Sign in
          </Link>
        </div>
      </section>
    </div>
  );
}
