"use client";

import { useState } from "react";

const DEFAULT_EMBED_URL =
  "https://embed.liveavatar.com/v1/0401f8b3-c870-4ece-8b42-f8464cb853eb?orientation=horizontal";

const ALLOWED_HOST = "embed.liveavatar.com";

function resolveEmbedUrl(candidate: string | undefined): string {
  if (!candidate) return DEFAULT_EMBED_URL;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" && url.hostname === ALLOWED_HOST ? url.toString() : DEFAULT_EMBED_URL;
  } catch {
    return DEFAULT_EMBED_URL;
  }
}

const EMBED_URL = resolveEmbedUrl(process.env.NEXT_PUBLIC_LIVEAVATAR_EMBED_URL);

export default function LiveAvatarEmbed({ name }: { name: string }) {
  const [open, setOpen] = useState(false);

  return (
    <section aria-label={`${name} embedded avatar`} className="rounded-2xl border border-fuchsia-400/30 bg-[#0b0f24] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wider text-fuchsia-200">{name} live embed</h2>
          <p className="text-xs text-slate-400">Talk to the avatar with your microphone, hosted by LiveAvatar.</p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/20 px-3 py-1.5 text-xs font-extrabold uppercase text-fuchsia-100 hover:bg-fuchsia-500/30"
        >
          {open ? "Close embed" : "Open embed"}
        </button>
      </div>

      {open && (
        <iframe
          src={EMBED_URL}
          allow="microphone"
          title="LiveAvatar Embed"
          loading="lazy"
          referrerPolicy="strict-origin-when-cross-origin"
          className="mt-3 w-full rounded-xl border-0 bg-black"
          style={{ aspectRatio: "16/9" }}
        />
      )}
    </section>
  );
}
