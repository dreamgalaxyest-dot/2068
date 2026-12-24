"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

type Mode = "sign-in" | "sign-up";

const inputClass =
  "h-11 w-full rounded-lg border border-input bg-background/70 px-3 text-sm text-foreground placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

function describeError(error: { message?: string } | null | undefined, isSignUp: boolean) {
  const message = error?.message?.trim();
  if (message) return message;
  return isSignUp
    ? "We could not create your account. Please check your details and try again."
    : "We could not sign you in. Please check your email and password.";
}

export function AuthForm({ mode, next }: { mode: Mode; next: string }) {
  const router = useRouter();
  const isSignUp = mode === "sign-up";
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    const name = String(form.get("name") ?? "").trim();

    setPending(true);
    setError(null);
    try {
      const result = isSignUp
        ? await authClient.signUp.email({ email, password, name })
        : await authClient.signIn.email({ email, password });

      if (result.error) {
        setError(describeError(result.error, isSignUp));
        setPending(false);
        return;
      }

      router.push(next);
      router.refresh();
    } catch {
      setError("The account service could not be reached. Please try again in a moment.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex w-full flex-col gap-4 rounded-2xl border border-border bg-card/80 p-6">
      {isSignUp ? (
        <div className="flex flex-col gap-2">
          <label htmlFor="auth-name" className="text-sm font-medium text-foreground">
            Gamer tag
          </label>
          <input
            id="auth-name"
            name="name"
            required
            autoComplete="nickname"
            maxLength={60}
            placeholder="How other competitors will see you"
            className={inputClass}
          />
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <label htmlFor="auth-email" className="text-sm font-medium text-foreground">
          Email
        </label>
        <input
          id="auth-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="you@example.com"
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="auth-password" className="text-sm font-medium text-foreground">
          Password
        </label>
        <input
          id="auth-password"
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={isSignUp ? "new-password" : "current-password"}
          placeholder={isSignUp ? "At least 8 characters" : "Your password"}
          className={inputClass}
        />
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <Button type="submit" disabled={pending} className="neon-btn !min-h-11 !w-full !text-sm">
        {pending ? (isSignUp ? "Creating account..." : "Signing in...") : isSignUp ? "Create account" : "Sign in"}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        {isSignUp ? "Already have an account?" : "New to the galaxy?"}{" "}
        <Link
          href={`/${isSignUp ? "sign-in" : "sign-up"}?next=${encodeURIComponent(next)}`}
          className="font-semibold text-accent hover:underline"
        >
          {isSignUp ? "Sign in" : "Create an account"}
        </Link>
      </p>
    </form>
  );
}
