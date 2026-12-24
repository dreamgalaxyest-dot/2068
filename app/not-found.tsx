import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-5 px-4 text-center">
      <p className="font-display text-sm font-semibold tracking-[0.3em] text-accent uppercase">
        Lost in space
      </p>
      <h1 className="text-balance font-display text-4xl font-bold text-white sm:text-5xl">
        404 | This page could not be found
      </h1>
      <p className="max-w-md text-pretty text-base leading-relaxed text-zinc-300">
        The page you are looking for drifted out of orbit, or the link is out of date.
      </p>
      <Link href="/" className="neon-btn !min-h-11 !px-6 !text-sm">
        Return to Home
      </Link>
    </div>
  );
}
