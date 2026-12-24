import type { Metadata } from "next";
import Link from "next/link";

import { AuthForm } from "@/components/auth-form";
import { BrandMark } from "@/components/brand-mark";

export const metadata: Metadata = { title: "Sign in" };

function safeNext(raw: string | string[] | undefined) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  return value;
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const target = safeNext(next);

  return (
    <div className="mx-auto flex w-full max-w-md flex-col items-center gap-6 py-6 sm:py-10">
      <div className="flex flex-col items-center gap-3 text-center">
        <BrandMark className="size-16" sizes="64px" priority decorative />
        <h1 className="font-display text-3xl font-bold text-white">Welcome back, competitor</h1>
        <p className="text-sm text-muted-foreground">
          Sign in to manage your matches, wallet, and rank.
        </p>
      </div>
      <AuthForm mode="sign-in" next={target} />
      <Link href="/" className="text-xs text-muted-foreground transition-colors hover:text-foreground">
        ← Back to home
      </Link>
    </div>
  );
}
