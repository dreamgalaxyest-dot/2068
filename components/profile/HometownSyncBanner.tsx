"use client";

import React, { useEffect, useState } from "react";

export default function HometownSyncBanner({
  userId,
  onHometownLoaded,
}: {
  userId?: string;
  onHometownLoaded?: (hometown: string) => void;
}) {
  const [hometown, setHometown] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    fetch(`/api/profile/preferences?userId=${encodeURIComponent(userId)}`)
      .then((res) => res.json())
      .then((data) => {
        const saved = (data.hometown || "").trim();
        setHometown(saved);
        if (onHometownLoaded) onHometownLoaded(saved);
      })
      .finally(() => setLoading(false));
  }, [userId]);

  if (loading) {
    return (
      <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs text-slate-400">
        Syncing profile hometown...
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-cyan-500/25 bg-[#090d16] px-4 py-2.5 text-xs">
      <div className="flex items-center gap-2">
        <span className="text-cyan-400" aria-hidden="true">
          📍
        </span>
        <span className="font-bold uppercase tracking-wider text-slate-400">
          Home Turf:
        </span>
        {hometown ? (
          <span className="font-extrabold text-emerald-400">{hometown}</span>
        ) : (
          <span className="font-semibold text-amber-300">No Hometown Saved Yet</span>
        )}
      </div>

      <a
        href="/profile"
        className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-3 py-1 font-extrabold text-cyan-200 transition hover:bg-cyan-500/25"
      >
        {hometown ? "Edit in Profile" : "Set Hometown in Profile →"}
      </a>
    </div>
  );
}
