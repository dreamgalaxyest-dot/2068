import Link from "next/link";

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-white/5">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between md:px-6">
        <p>© {year} Dream Galaxy EST. Competitive gaming, tournaments, and live entertainment.</p>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Link href="/#arena" className="transition-colors hover:text-foreground">
            Cosmic Arena
          </Link>
          <Link href="/#ranks" className="transition-colors hover:text-foreground">
            Ranks
          </Link>
          <Link href="/#matchmaking" className="transition-colors hover:text-foreground">
            Matchmaking
          </Link>
          <Link href="/sign-in" className="transition-colors hover:text-foreground">
            Sign in
          </Link>
          <Link href="/sign-up" className="transition-colors hover:text-foreground">
            Create account
          </Link>
        </nav>
      </div>
    </footer>
  );
}
