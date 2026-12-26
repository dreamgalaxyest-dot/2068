"use client";

import React, { useEffect, useState } from "react";

interface ActivePlayer {
  id: string;
  gamertag: string;
  avatar_url?: string | null;
  hometown?: string | null;
  tier: string;
  sr_points: number;
  verified_wins: number;
  verified_losses: number;
  current_activity: string;
}

function ActivityBadge({ activity }: { activity: string }) {
  const styles =
    activity === "Go Live"
      ? "border-rose-400/50 bg-rose-500/20 text-rose-300"
      : activity === "In Match"
      ? "border-amber-400/50 bg-amber-500/20 text-amber-300"
      : activity.includes("Queue")
      ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-300"
      : "border-cyan-400/40 bg-cyan-500/15 text-cyan-300";

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${styles}`}>
      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
      {activity}
    </span>
  );
}

export default function ClickableOnlineRoster({
  currentUserId,
  currentActivity = "Online",
}: {
  currentUserId?: string;
  currentActivity?: string;
}) {
  const [open, setOpen] = useState(false);
  const [players, setPlayers] = useState<ActivePlayer[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [queueCount, setQueueCount] = useState<number>(0);

  const fetchActivePlayers = async () => {
    try {
      const res = await fetch("/api/presence/active");
      const data = await res.json();
      if (res.ok) {
        setPlayers(data.players || []);
        setOnlineCount(data.onlineCount || 0);
        setQueueCount(data.queueCount || 0);
      }
    } catch {
      // Silent retry on next interval
    }
  };

  // Send heartbeat every 30s and refresh live signed-in player roster
  useEffect(() => {
    const ping = async () => {
      if (currentUserId) {
        await fetch("/api/presence/active", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: currentUserId, activity: currentActivity }),
        }).catch(() => {});
      }
      await fetchActivePlayers();
    };

    ping();
    const interval = setInterval(ping, 30000);
    return () => clearInterval(interval);
  }, [currentUserId, currentActivity]);

  return (
    <>
      {/* Clickable "Players in Queue / Online" Pill */}
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          fetchActivePlayers();
        }}
        className="inline-flex items-center gap-2.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-extrabold text-emerald-300 shadow-lg transition hover:border-emerald-300 hover:bg-emerald-500/25"
      >
        <span className="h-2 w-2 animate-ping rounded-full bg-emerald-400" />
        <span>
          {queueCount} in Queue • {onlineCount} Online
        </span>
        <span className="text-[10px] uppercase text-emerald-200/80">View →</span>
      </button>

      {/* Slide-Over / Modal Live Roster Drawer */}
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-[#070b16] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 bg-[#0c1222] px-5 py-4">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-widest text-cyan-300">
                  DreamGalaxyEst Live Radar
                </p>
                <h3 className="text-lg font-black text-white">
                  Active Signed-In Players ({onlineCount} Online • {queueCount} in Queue)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-white/15 hover:text-white"
              >
                ✕ Close
              </button>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {players.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-400">
                  No other players active right this second.
                </p>
              ) : (
                players.map((player) => (
                  <div
                    key={player.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-white">
                          {player.gamertag}
                        </span>
                        <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                          {player.tier} ({player.sr_points} SR)
                        </span>
                        <ActivityBadge activity={player.current_activity} />
                      </div>
                      <p className="mt-1 text-xs text-slate-400">
                        {player.hometown?.trim() ? player.hometown : "Hometown Unset"} • Record:{" "}
                        <span className="font-semibold text-slate-200">
                          {player.verified_wins}W-{player.verified_losses}L
                        </span>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {player.current_activity === "Go Live" && (
                        <a
                          href={`/live?host=${encodeURIComponent(player.gamertag)}`}
                          className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-extrabold uppercase text-white hover:bg-rose-400"
                        >
                          Watch Live
                        </a>
                      )}
                      {player.id !== currentUserId && (
                        <>
                          <a
                            href={`/matches?challenge=${encodeURIComponent(player.gamertag)}`}
                            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold uppercase text-slate-950 hover:bg-emerald-400"
                          >
                            Challenge
                          </a>
                          <a
                            href={`/orbit?dm=${encodeURIComponent(player.gamertag)}`}
                            className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-extrabold uppercase text-cyan-200 hover:bg-cyan-500/25"
                          >
                            Orbit
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
