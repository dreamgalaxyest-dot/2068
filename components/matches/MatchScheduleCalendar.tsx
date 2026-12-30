"use client";

import React, { useEffect, useMemo, useState } from "react";

const PROMO_PAYMENT_LINK = "https://buy.stripe.com/bJe6oI2z59Ac3Qd1wKco007";

interface DayCapacity {
  scheduled_date: string;
  booked_count: number;
  remaining_slots: number;
  is_maxed_out: boolean;
}

interface PlayerProfile {
  id: string;
  gamertag: string;
  hometown?: string | null;
  sr_points: number;
  tier: string;
}

export default function MatchScheduleCalendar({
  userId,
  onMatchScheduled,
}: {
  userId: string;
  onMatchScheduled?: (match: any, shareUrl: string) => void;
}) {
  const [daysMap, setDaysMap] = useState<Record<string, DayCapacity>>({});
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [gameTitle, setGameTitle] = useState("NBA 2K27");
  const [matchType, setMatchType] = useState("1v1 Ranked Duel");
  const [wagerCb, setWagerCb] = useState<number>(100);
  const [isPromoted, setIsPromoted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null);
  const [payUrl, setPayUrl] = useState<string | null>(null);

  // Generate next 21 calendar days so players can see open vs maxed-out dates
  const upcomingDates = useMemo(() => {
    const list: string[] = [];
    const today = new Date();
    for (let i = 0; i < 21; i++) {
      const d = new Date(today);
      d.setDate(today.getDate() + i);
      list.push(d.toISOString().split("T")[0]);
    }
    return list;
  }, []);

  useEffect(() => {
    if (!userId) return;
    fetch(`/api/matches/schedule?userId=${encodeURIComponent(userId)}`)
      .then((res) => res.json())
      .then((data) => {
        const map: Record<string, DayCapacity> = {};
        (data.days || []).forEach((item: DayCapacity) => {
          map[item.scheduled_date.slice(0, 10)] = item;
        });
        setDaysMap(map);
        setProfile(data.profile || null);
      });
  }, [userId]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDate) {
      setErrorMsg("Please select an open date on the calendar first.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setCreatedShareUrl(null);
    setPayUrl(null);

    try {
      const res = await fetch("/api/matches/schedule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          player1Id: userId,
          gameTitle,
          matchType,
          scheduledDate: selectedDate,
          wagerCb,
          isPromoted,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not schedule match");

      setCreatedShareUrl(data.shareUrl);
      // Admins are promoted directly; everyone else pays the $10 link, and the Stripe webhook turns promotion on.
      if (isPromoted && !data.promoted && data.match?.id) {
        const url = `${PROMO_PAYMENT_LINK}?client_reference_id=${encodeURIComponent(`promo_${data.match.id}`)}`;
        setPayUrl(url);
        window.open(url, "_blank", "noopener,noreferrer");
      }
      if (onMatchScheduled) onMatchScheduled(data.match, data.shareUrl);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 rounded-2xl border border-cyan-500/30 bg-[#080c18] p-5 text-white shadow-2xl">
      {/* Header + Profile Hometown Sync */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
            Fair Match Scheduling • 1 Match / Week Limit
          </span>
          <h3 className="mt-2 text-xl font-extrabold text-white">
            Select an Open Match Date (100-Match Daily Cap)
          </h3>
        </div>

        {/* Synced Profile Hometown */}
        <div className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-right">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Your Profile Hometown
          </p>
          {profile?.hometown?.trim() ? (
            <p className="text-sm font-extrabold text-emerald-400">
              {profile.hometown}
            </p>
          ) : (
            <a
              href="/profile"
              className="text-xs font-bold text-amber-300 underline hover:text-amber-200"
            >
              Set Hometown in Profile →
            </a>
          )}
        </div>
      </div>

      {/* Availability Calendar Grid (Shows Open vs. 100/100 Maxed Out Dates) */}
      <div>
        <div className="mb-2.5 flex items-center justify-between text-xs text-slate-400">
          <span>Tap an open date below (100 scheduled matches max per day)</span>
          <span className="font-semibold text-emerald-400">
            Green = Open • Red = 100/100 Maxed Out
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:grid-cols-7">
          {upcomingDates.map((dateStr) => {
            const info = daysMap[dateStr];
            const booked = info?.booked_count ?? 0;
            const maxed = booked >= 100 || Boolean(info?.is_maxed_out);
            const isSelected = selectedDate === dateStr;
            const dateObj = new Date(`${dateStr}T12:00:00`);

            return (
              <button
                key={dateStr}
                type="button"
                disabled={maxed}
                onClick={() => setSelectedDate(dateStr)}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                  maxed
                    ? "cursor-not-allowed border-rose-500/30 bg-rose-950/25 opacity-60"
                    : isSelected
                    ? "border-emerald-400 bg-emerald-500/20 ring-2 ring-emerald-400/50"
                    : "border-white/10 bg-white/[0.03] hover:border-cyan-400/50 hover:bg-cyan-500/10"
                }`}
              >
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  {dateObj.toLocaleDateString(undefined, { weekday: "short" })}
                </span>
                <span className="text-sm font-black text-white">
                  {dateObj.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                </span>
                <span
                  className={`mt-1.5 rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                    maxed
                      ? "bg-rose-500/20 text-rose-300"
                      : "bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  {maxed ? "100/100 MAXED" : `${booked}/100 Open`}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Match Details & CloutBucks-Only Stake */}
      <form onSubmit={handleSchedule} className="space-y-4 border-t border-white/10 pt-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-400">
              Game Title
            </label>
            <input
              type="text"
              value={gameTitle}
              onChange={(e) => setGameTitle(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-400">
              Match Format
            </label>
            <select
              value={matchType}
              onChange={(e) => setMatchType(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
            >
              <option value="1v1 Ranked Duel">1v1 Ranked Duel</option>
              <option value="2v2 Duo Showdown">2v2 Duo Showdown</option>
              <option value="Squad vs Squad">Squad vs Squad</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-400">
              Wager Stake (CloutBucks Only — No USD)
            </label>
            <div className="relative mt-1">
              <span className="absolute left-3.5 top-2.5 text-xs font-black text-amber-400">
                CB
              </span>
              <input
                type="number"
                min={0}
                step={10}
                value={wagerCb}
                onChange={(e) => setWagerCb(Math.max(0, Number(e.target.value)))}
                className="w-full rounded-xl border border-white/15 bg-slate-950 py-2.5 pl-10 pr-3.5 text-sm font-bold text-amber-300 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Optional $10/Week Match Promote Add-On */}
        <div className="rounded-xl border border-amber-400/35 bg-gradient-to-r from-amber-500/10 via-purple-500/10 to-cyan-500/10 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={isPromoted}
                onChange={(e) => setIsPromoted(e.target.checked)}
                className="mt-1 h-4 w-4 rounded accent-amber-400"
              />
              <div>
                <span className="text-sm font-extrabold text-amber-300">
                  Promote This Match Across All DreamGalaxyEst Platforms & Podcast — $10 / Week
                </span>
                <p className="mt-0.5 text-xs text-slate-300">
                  Your ticket is featured on every DreamGalaxyEst channel and the weekly podcast.
                </p>
              </div>
            </label>


          </div>
        </div>

        {errorMsg ? (
          <p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-xs font-semibold text-rose-300">
            {errorMsg}
          </p>
        ) : null}

        {createdShareUrl ? (
          <p className="rounded-xl border border-emerald-400/40 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-300">
            Match ticket created! Share it: {createdShareUrl}
          </p>
        ) : null}

        {payUrl ? (
          <p className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-xs font-semibold text-amber-200">
            Your promotion turns on as soon as the $10 payment clears.{" "}
            <a href={payUrl} target="_blank" rel="noopener noreferrer" className="font-black text-amber-300 underline">
              Open the payment page
            </a>
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {submitting ? "Scheduling..." : isPromoted ? "Lock In Match Ticket & Pay $10 to Promote" : "Lock In Match Ticket"}
        </button>
      </form>
    </div>
  );
}

