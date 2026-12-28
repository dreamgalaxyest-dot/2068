"use client";

import React from "react";
import Link from "next/link";
import { officialTierName } from "@/lib/tiers";

export interface MatchTicketData {
  id: string;
  match_id?: string;
  ticket_code: string;
  game_title: string;
  match_type?: string | null;
  platform?: string | null;
  scheduled_date?: string | null;
  status: "open" | "locked_in_escrow" | "verifying" | "settled" | "disputed" | "refunded";
  wager_cb: number | string;
  winner_id?: string | null;
  player1_id: string;
  player1_gamertag: string;
  player1_hometown?: string | null;
  player1_avatar?: string | null;
  player1_sr: number;
  player1_tier: string;
  player1_record?: string | null;
  player1_score?: number | null;
  player1_odds_tag: "FAVORITE" | "UNDERDOG" | "TIE" | "OPEN";
  player2_id?: string | null;
  player2_gamertag?: string | null;
  player2_hometown?: string | null;
  player2_avatar?: string | null;
  player2_sr?: number | null;
  player2_tier?: string | null;
  player2_record?: string | null;
  player2_score?: number | null;
  player2_odds_tag: "FAVORITE" | "UNDERDOG" | "TIE" | "OPEN";
  is_promoted?: boolean;
  promo_share_slug?: string | null;
}

const tierLabel = (tier?: string | null) => officialTierName(tier ?? null);
const dateLabel = (value?: string | null) => {
  if (!value) return "Date TBD";
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "Date TBD"
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

/** Real gamertag only: falls back to a readable label, never "Player A" or a raw room slug. */
const displayTag = (tag?: string | null, fallback?: string) => {
  const clean = (tag ?? "").trim();
  if (clean && !/^(player|player [ab]|side [ab])$/i.test(clean)) return clean;
  return fallback?.trim() || "Challenger";
};

function TicketAvatar({ avatar, tag }: { avatar?: string | null; tag: string }) {
  if (avatar && /^(data:image\/|https?:\/\/|\/)/.test(avatar)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={avatar} alt="" className="size-9 shrink-0 rounded-full border border-white/15 object-cover" />;
  }
  return (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-cyan-400/40 bg-cyan-500/15 text-sm font-black text-cyan-200">
      {tag.replace(/^@/, "").slice(0, 1).toUpperCase() || "D"}
    </span>
  );
}

function OddsTagPill({ tag }: { tag: string }) {
  if (tag === "OPEN") return null;
  const styles =
    tag === "FAVORITE"
      ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/40"
      : tag === "UNDERDOG"
      ? "bg-amber-500/20 text-amber-300 border-amber-400/40"
      : "bg-cyan-500/20 text-cyan-300 border-cyan-400/40";

  return (
    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${styles}`}>
      {tag}
    </span>
  );
}

export default function DGMatchTicket({
  ticket,
  viewerUserId,
  onJoinMatch,
  href,
  joinPending = false,
}: {
  ticket: MatchTicketData;
  viewerUserId?: string;
  onJoinMatch?: (matchId: string) => void;
  /** Link to the dynamic match ticket page (/matches/[id]). */
  href?: string;
  joinPending?: boolean;
}) {
  const matchId = ticket.match_id || ticket.id;
  const p1Tag = displayTag(ticket.player1_gamertag, ticket.player1_gamertag);
  const p2Tag = ticket.player2_gamertag ? displayTag(ticket.player2_gamertag) : null;
  const wagerNum = Number(ticket.wager_cb || 0);
  const totalPot = wagerNum * 2;
  const isSettled = ticket.status === "settled" || ticket.status === "refunded" ? ticket.status === "settled" : false;
  const hasOpponent = Boolean(ticket.player2_id && p2Tag);
  const p1Sr = Number(ticket.player1_sr ?? 0);
  const p2Sr = Number(ticket.player2_sr ?? 0);
  const srGap = Math.abs(p1Sr - p2Sr);
  const favorite =
    ticket.player1_odds_tag === "FAVORITE"
      ? p1Tag
      : ticket.player2_odds_tag === "FAVORITE" && p2Tag
      ? p2Tag
      : null;
  const underdog =
    ticket.player1_odds_tag === "UNDERDOG"
      ? p1Tag
      : ticket.player2_odds_tag === "UNDERDOG" && p2Tag
      ? p2Tag
      : null;
  const displayStatus =
    !hasOpponent && ticket.status === "locked_in_escrow"
      ? "OPEN"
      : ticket.status === "locked_in_escrow" && wagerNum === 0
      ? "MATCH SET"
      : ticket.status.replaceAll("_", " ");
  const p1Won = isSettled && ticket.winner_id === ticket.player1_id;
  const p2Won = isSettled && Boolean(ticket.winner_id) && ticket.winner_id === ticket.player2_id;

  const viewerResult =
    isSettled && viewerUserId
      ? ticket.winner_id === viewerUserId
        ? "WON"
        : "LOST"
      : null;

  const title = (ticket.game_title || "").trim() && !/^open challenge$/i.test((ticket.game_title || "").trim())
    ? ticket.game_title.trim()
    : `${p1Tag}'s ${ticket.match_type || "Open Challenge"}`;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#090d16] text-white shadow-2xl">
      <div className="h-1.5 w-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-amber-400" />

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0d1322] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-cyan-400/50 bg-cyan-500/15 text-xs font-black tracking-tighter text-cyan-300">
            DG
          </div>
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-widest text-cyan-300">
              Not for Fame • CloutBucks Ticket
            </p>
            <p className="text-xs font-semibold text-slate-300">
              {href ? (
                <Link href={href} className="underline-offset-2 hover:underline">
                  {title}
                </Link>
              ) : (
                title
              )}
              {ticket.match_type ? ` • ${ticket.match_type}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {ticket.is_promoted && (
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
              Promoted
            </span>
          )}
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${
              viewerResult === "WON" || (isSettled && !viewerResult)
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                : viewerResult === "LOST"
                ? "bg-rose-500/20 text-rose-300 border border-rose-400/40"
                : ticket.status === "locked_in_escrow"
                ? "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40"
                : "bg-white/10 text-slate-300 border border-white/15"
            }`}
          >
            {viewerResult ? `${viewerResult} • SETTLED` : displayStatus}
          </span>
        </div>
      </div>

      {hasOpponent && favorite && underdog ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/30 px-4 py-2 text-[10px] font-extrabold uppercase tracking-wider">
          <span className="text-emerald-300">Favorite: {favorite}</span>
          <span className="text-slate-400">{srGap > 0 ? `${srGap} SR gap` : "Even matchup"}</span>
          <span className="text-amber-300">Underdog: {underdog}</span>
        </div>
      ) : null}

      <div className="space-y-2.5 p-4">
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
            p1Won ? "border-emerald-400/60 bg-emerald-500/10" : "border-white/10 bg-white/[0.03]"
          }`}
        >
          <TicketAvatar avatar={ticket.player1_avatar} tag={p1Tag} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-base font-extrabold text-white">{p1Tag}</span>
              <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                {tierLabel(ticket.player1_tier)} · {p1Sr} SR
              </span>
              <OddsTagPill tag={ticket.player1_odds_tag} />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {ticket.player1_hometown?.trim() ? `${ticket.player1_hometown.trim()} • ` : ""}Record:{" "}
              <span className="font-semibold text-slate-200">{ticket.player1_record?.trim() || "0-0"}</span>
            </p>
          </div>

          <div className="text-right">
            {isSettled ? (
              <div>
                <p className="text-2xl font-black text-white">{ticket.player1_score ?? (p1Won ? "W" : "L")}</p>
                <span className={`text-[10px] font-extrabold uppercase ${p1Won ? "text-emerald-400" : "text-slate-500"}`}>
                  {p1Won ? "WINNER" : "FINAL"}
                </span>
              </div>
            ) : (
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                {hasOpponent ? "Locked In" : "Host"}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 text-[11px] font-bold uppercase tracking-widest text-slate-500">
          <span className="h-px flex-1 bg-white/10" />
          <span>VS • {dateLabel(ticket.scheduled_date)}</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        {hasOpponent && p2Tag ? (
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${
              p2Won ? "border-emerald-400/60 bg-emerald-500/10" : "border-white/10 bg-white/[0.03]"
            }`}
          >
            <TicketAvatar avatar={ticket.player2_avatar} tag={p2Tag} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-base font-extrabold text-white">{p2Tag}</span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                  {tierLabel(ticket.player2_tier)} · {Number(ticket.player2_sr ?? 0)} SR
                </span>
                <OddsTagPill tag={ticket.player2_odds_tag} />
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {ticket.player2_hometown?.trim() ? `${ticket.player2_hometown.trim()} • ` : ""}Record:{" "}
                <span className="font-semibold text-slate-200">{ticket.player2_record?.trim() || "0-0"}</span>
              </p>
            </div>

            <div className="text-right">
              {isSettled ? (
                <div>
                  <p className="text-2xl font-black text-white">{ticket.player2_score ?? (p2Won ? "W" : "L")}</p>
                  <span className={`text-[10px] font-extrabold uppercase ${p2Won ? "text-emerald-400" : "text-slate-500"}`}>
                    {p2Won ? "WINNER" : "FINAL"}
                  </span>
                </div>
              ) : (
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">Locked In</span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-cyan-400/35 bg-cyan-500/5 p-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-cyan-200">Open challenger slot — waiting for an opponent</p>
              <p className="text-xs text-slate-400">
                Step up against {p1Tag} for {wagerNum.toLocaleString()} CB.
              </p>
            </div>
            {onJoinMatch && viewerUserId && viewerUserId !== ticket.player1_id && ticket.match_id && (
              <button
                type="button"
                disabled={joinPending}
                onClick={() => onJoinMatch(ticket.match_id!)}
                className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-extrabold uppercase text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
              >
                {joinPending ? "Joining…" : "Accept & Join"}
              </button>
            )}
            {!onJoinMatch && href && viewerUserId !== ticket.player1_id && (
              <Link
                href={href}
                className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-extrabold uppercase text-slate-950 transition hover:bg-emerald-400"
              >
                Accept & Join
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-dashed border-white/20 bg-[#0c111e] px-4 py-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Stake (CloutBucks only)</p>
            <p className="mt-0.5 text-base font-black text-amber-300">{wagerNum.toLocaleString()} CB</p>
          </div>
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              {isSettled ? "Total Payout Settled" : "Total Escrow Pot"}
            </p>
            <p className="mt-0.5 text-base font-black text-emerald-400">{totalPot.toLocaleString()} CB</p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">
          <span>Ticket {ticket.ticket_code}</span>
          {href ? (
            <Link href={href} className="font-sans font-bold text-cyan-300 normal-case tracking-normal underline-offset-2 hover:underline">
              View match ticket →
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
