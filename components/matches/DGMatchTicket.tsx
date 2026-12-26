"use client";

import React from "react";
import { officialTierName } from "@/lib/tiers";

export interface MatchTicketData {
  id: string;
  ticket_code: string;
  game_title: string;
  match_type?: string | null;
  scheduled_date?: string | null;
  status: "open" | "locked_in_escrow" | "verifying" | "settled" | "disputed" | "refunded";
  wager_cb: number | string;
  winner_id?: string | null;
  player1_id: string;
  player1_gamertag: string;
  player1_hometown?: string | null;
  player1_sr: number;
  player1_tier: string;
  player1_record?: string | null;
  player1_score?: number | null;
  player1_odds_tag: "FAVORITE" | "UNDERDOG" | "TIE" | "OPEN";
  player2_id?: string | null;
  player2_gamertag?: string | null;
  player2_hometown?: string | null;
  player2_sr?: number | null;
  player2_tier?: string | null;
  player2_record?: string | null;
  player2_score?: number | null;
  player2_odds_tag: "FAVORITE" | "UNDERDOG" | "TIE" | "OPEN";
  is_promoted?: boolean;
  promo_share_slug?: string | null;
}

const tierLabel = (tier?: string | null) => officialTierName(tier ?? null);
const recordLabel = (record?: string | null) => (record && record.trim() ? record : "0-0");
const dateLabel = (value?: string | null) => {
  if (!value) return "Date TBD";
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "Date TBD"
    : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};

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
}: {
  ticket: MatchTicketData;
  viewerUserId?: string;
  onJoinMatch?: (ticketId: string) => void;
}) {
  const wagerNum = Number(ticket.wager_cb || 0);
  const totalPot = wagerNum * 2;
  const isSettled = ticket.status === "settled";
  const hasOpponent = Boolean(ticket.player2_id);
  const p1Sr = Number(ticket.player1_sr ?? 0);
  const p2Sr = Number(ticket.player2_sr ?? 0);
  const srGap = Math.abs(p1Sr - p2Sr);
  const favorite =
    ticket.player1_odds_tag === "FAVORITE"
      ? ticket.player1_gamertag
      : ticket.player2_odds_tag === "FAVORITE"
      ? ticket.player2_gamertag
      : null;
  const underdog =
    ticket.player1_odds_tag === "UNDERDOG"
      ? ticket.player1_gamertag
      : ticket.player2_odds_tag === "UNDERDOG"
      ? ticket.player2_gamertag
      : null;
  const displayStatus =
    !hasOpponent && ticket.status === "locked_in_escrow"
      ? "OPEN"
      : ticket.status === "locked_in_escrow" && wagerNum === 0
      ? "MATCH SET"
      : ticket.status.replaceAll("_", " ");
  const p1Won = isSettled && ticket.winner_id === ticket.player1_id;
  const p2Won = isSettled && ticket.winner_id && ticket.winner_id === ticket.player2_id;

  const viewerResult =
    isSettled && viewerUserId
      ? ticket.winner_id === viewerUserId
        ? "WON"
        : "LOST"
      : null;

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
              Bragging Rights • Official Ticket
            </p>
            <p className="text-xs font-semibold text-slate-300">
              {ticket.game_title}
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
            {viewerResult
              ? `${viewerResult} • SETTLED`
              : displayStatus}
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
          className={`flex items-center justify-between rounded-xl border p-3 ${
            p1Won
              ? "border-emerald-400/60 bg-emerald-500/10"
              : "border-white/10 bg-white/[0.03]"
          }`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-base font-extrabold text-white">
                {ticket.player1_gamertag}
              </span>
              <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                {tierLabel(ticket.player1_tier)} · {ticket.player1_sr} SR
              </span>
              <OddsTagPill tag={ticket.player1_odds_tag} />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {ticket.player1_hometown?.trim() ? ticket.player1_hometown : "Hometown Unset"} • Record:{" "}
              <span className="font-semibold text-slate-200">{recordLabel(ticket.player1_record)}</span>
            </p>
          </div>

          <div className="text-right">
            {isSettled ? (
              <div>
                <p className="text-2xl font-black text-white">{ticket.player1_score ?? 0}</p>
                <span
                  className={`text-[10px] font-extrabold uppercase ${
                    p1Won ? "text-emerald-400" : "text-slate-500"
                  }`}
                >
                  {p1Won ? "WINNER (+100 SR)" : "+25 SR"}
                </span>
              </div>
            ) : (
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Locked In
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 text-[11px] font-bold uppercase tracking-widest text-slate-500">
          <span className="h-px flex-1 bg-white/10" />
          <span>VS • {dateLabel(ticket.scheduled_date)}</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>

        {ticket.player2_id && ticket.player2_gamertag ? (
          <div
            className={`flex items-center justify-between rounded-xl border p-3 ${
              p2Won
                ? "border-emerald-400/60 bg-emerald-500/10"
                : "border-white/10 bg-white/[0.03]"
            }`}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-base font-extrabold text-white">
                  {ticket.player2_gamertag}
                </span>
                <span className="rounded bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                  {tierLabel(ticket.player2_tier)} · {ticket.player2_sr ?? 0} SR
                </span>
                <OddsTagPill tag={ticket.player2_odds_tag} />
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {ticket.player2_hometown?.trim() ? ticket.player2_hometown : "Hometown Unset"} • Record:{" "}
                <span className="font-semibold text-slate-200">{recordLabel(ticket.player2_record)}</span>
              </p>
            </div>

            <div className="text-right">
              {isSettled ? (
                <div>
                  <p className="text-2xl font-black text-white">{ticket.player2_score ?? 0}</p>
                  <span
                    className={`text-[10px] font-extrabold uppercase ${
                      p2Won ? "text-emerald-400" : "text-slate-500"
                    }`}
                  >
                    {p2Won ? "WINNER (+100 SR)" : "+25 SR"}
                  </span>
                </div>
              ) : (
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Locked In
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between rounded-xl border border-dashed border-cyan-400/35 bg-cyan-500/5 p-3">
            <div>
              <p className="text-sm font-bold text-cyan-200">
                Open Challenger Slot — Waiting for Opponent
              </p>
              <p className="text-xs text-slate-400">
                Lock in with your verified profile & {wagerNum} CB stake
              </p>
            </div>
            {onJoinMatch && viewerUserId && viewerUserId !== ticket.player1_id && (
              <button
                onClick={() => onJoinMatch(ticket.id)}
                className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-extrabold uppercase text-slate-950 transition hover:bg-emerald-400"
              >
                Accept Match
              </button>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-dashed border-white/20 bg-[#0c111e] px-4 py-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-white/10 bg-black/40 p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Wager (CloutBucks Only)
            </p>
            <p className="mt-0.5 text-base font-black text-amber-300">
              {wagerNum.toLocaleString()} CB
            </p>
          </div>
          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
              {isSettled ? "Total Payout Settled" : "Total Escrow Pot"}
            </p>
            <p className="mt-0.5 text-base font-black text-emerald-400">
              {totalPot.toLocaleString()} CB
            </p>
          </div>
        </div>
        <p className="mt-3 text-center font-mono text-[10px] uppercase tracking-widest text-slate-500">
          Ticket {ticket.ticket_code}
        </p>
      </div>
    </div>
  );
}

