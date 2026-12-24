"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, Menu, X } from "lucide-react";

import { BrandMark } from "@/components/brand-mark";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/#arena", label: "Cosmic Arena" },
  { href: "/#ranks", label: "7-Tier Ranks" },
  { href: "/#matchmaking", label: "Matchmaking" },
  { href: "/#cloutbook", label: "CloutBook" },
];

export function SiteHeader() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [open, setOpen] = useState(false);
  const user = session?.user ?? null;

  async function onSignOut() {
    await authClient.signOut();
    router.push("/");
    router.refresh();
  }

  return (
    <header className="cosmic-header sticky top-0 z-30">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-3 md:px-6">
        <Link
          href="/"
          onClick={() => setOpen(false)}
          className="group flex shrink-0 items-center gap-3 focus-visible:outline-none"
        >
          <BrandMark className="logo-pulse size-11" sizes="44px" priority decorative />
          <span className="chrome-gold hidden font-display text-xl font-bold tracking-wide sm:block">
            DreamGalaxyEst
          </span>
          <span className="sr-only sm:hidden">DreamGalaxyEst home</span>
        </Link>

        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 md:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className={cn("ml-auto flex items-center gap-2", "md:ml-3")}>
          {user ? (
            <>
              <span className="hidden max-w-[10rem] truncate text-xs font-semibold text-foreground lg:block">
                {user.name}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className="flex h-9 items-center gap-1.5 rounded-full border border-white/15 px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-white/30 hover:text-foreground focus-visible:outline-none"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                Sign out
              </button>
            </>
          ) : (
            <>
              {isPending ? (
                <span className="h-9 w-16" aria-hidden="true" />
              ) : (
                <Link
                  href="/sign-in"
                  className="hidden h-9 items-center rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none sm:flex"
                >
                  Sign in
                </Link>
              )}
              <Link href="/sign-up" className="neon-btn !min-h-9 !px-4 !text-xs">
                Create account
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? "Close menu" : "Open menu"}
            className="flex size-9 items-center justify-center rounded-full border border-white/15 text-muted-foreground md:hidden"
          >
            {open ? <X className="size-4" aria-hidden="true" /> : <Menu className="size-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open ? (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-white/5 px-4 py-3 md:hidden">
          <ul className="flex flex-col gap-1">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground"
                >
                  {item.label}
                </Link>
              </li>
            ))}
            {!user ? (
              <li>
                <Link
                  href="/sign-in"
                  onClick={() => setOpen(false)}
                  className="block rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground"
                >
                  Sign in
                </Link>
              </li>
            ) : null}
          </ul>
        </nav>
      ) : null}
    </header>
  );
}
