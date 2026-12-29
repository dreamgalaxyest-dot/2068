"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCheck, Lock, Share2, Trash2, Video } from "lucide-react";
import { officialTierName } from "@/lib/tiers";
import { formatAmerican, matchOdds, SR_LOSS_AWARD, SR_WIN_AWARD, type SideOdds } from "@/lib/social/odds";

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
  /** Set once both sides are confirmed. From then on the ticket cannot be edited, re-staked or cancelled. */
  locked_in_stone_at?: string | null;
  player1_id: string;
  player1_gamertag: string;
  player1_hometown?: string | null;
  player1_avatar?: string | null;
  player1_sr: number;
  player1_tier: string;
  player1_record?: string | null;
  player1_score?: number | null;
  player1_odds_tag: "FAVORITE" | "UNDERDOG" | "TIE" | "EVEN" | "OPEN";
  player2_id?: string | null;
  player2_gamertag?: string | null;
  player2_hometown?: string | null;
  player2_avatar?: string | null;
  player2_sr?: number | null;
  player2_tier?: string | null;
  player2_record?: string | null;
  player2_score?: number | null;
  player2_odds_tag: "FAVORITE" | "UNDERDOG" | "TIE" | "EVEN" | "OPEN";
  is_promoted?: boolean;
  promo_share_slug?: string | null;
}

const NA_EAST = new Set("ME NH VT MA RI CT NY NJ PA DE MD DC VA WV NC SC GA FL OH MI IN KY TN AL".split(" "));
const NA_CENTRAL = new Set("IL WI MN IA MO AR LA MS ND SD NE KS OK TX".split(" "));
const NA_WEST = new Set("MT WY CO NM ID UT AZ NV WA OR CA AK HI".split(" "));

/** Region pill text such as "CHICAGO, IL • NA EAST", built from the player's synced hometown. */
function regionLabel(hometown?: string | null): { place: string; region: string; pill: string } {
  const place = (hometown ?? "").trim().toUpperCase();
  const state = /,\s*([A-Z]{2})\b/.exec(place)?.[1];
  const region = !state ? "" : NA_EAST.has(state) ? "NA EAST" : NA_CENTRAL.has(state) ? "NA CENTRAL" : NA_WEST.has(state) ? "NA WEST" : "";
  return { place, region, pill: [place, region].filter(Boolean).join(" • ") };
}

const tierLabel = (tier?: string | null) => officialTierName(tier ?? null).toUpperCase();

/** Real gamertag only: never "Player A", "Side B" or a raw room slug. */
const displayTag = (tag?: string | null, fallback = "Challenger") => {
  const clean = (tag ?? "").trim();
  if (clean && !/^(player|player [ab]|side [ab]|solo-.*)$/i.test(clean)) return clean;
  return fallback;
};

const tierTone = (tier?: string | null) => {
  const name = tierLabel(tier);
  if (name.includes("GOLD") || name.includes("PLATINUM") || name.includes("DIAMOND")) return "border-amber-400/40 bg-amber-500/15 text-amber-200";
  if (name.includes("BRONZE")) return "border-orange-400/40 bg-orange-500/15 text-orange-200";
  return "border-slate-300/30 bg-slate-400/15 text-slate-200";
};

function TicketAvatar({ avatar, tag }: { avatar?: string | null; tag: string }) {
  if (avatar && /^(data:image\/|https?:\/\/|\/)/.test(avatar)) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={avatar} alt={`${tag} avatar`} className="size-9 shrink-0 rounded-full border-2 border-white/25 object-cover" />;
  }
  return (
    <span
      aria-hidden="true"
      className="flex size-9 shrink-0 items-center justify-center rounded-full border-2 border-white/25 bg-white/10 text-sm font-black text-white"
    >
      {tag.replace(/^@/, "").slice(0, 1).toUpperCase() || "D"}
    </span>
  );
}

function OddsBadge({ odds }: { odds: SideOdds | null }) {
  if (!odds || odds.tag === "OPEN") return null;
  const tone =
    odds.tag === "FAVORITE"
      ? "bg-[#19f08a] text-[#04120b]"
      : odds.tag === "UNDERDOG"
      ? "bg-[#9b4dff] text-white"
      : "bg-cyan-400 text-[#04121a]";
  return (
    <span className={`rounded px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${tone}`}>{odds.label}</span>
  );
}

/** Decorative scan strip. Bar widths come from the ticket code so each ticket always draws the same pattern. */
function Barcode({ seed }: { seed: string }) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const bars = Array.from({ length: 64 }, () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    return 1 + (h % 3);
  });
  return (
    <div aria-hidden="true" className="flex h-9 items-stretch gap-[2px] overflow-hidden">
      {bars.map((w, i) => (
        <span key={i} className="bg-slate-300/70" style={{ width: w, flexShrink: 0 }} />
      ))}
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  LIVE: "border-[#19f08a]/70 bg-[#19f08a]/10 text-[#19f08a]",
  OPEN: "border-cyan-300/50 bg-cyan-400/10 text-cyan-200",
  SETTLED: "border-slate-300/40 bg-white/10 text-slate-200",
  VERIFYING: "border-amber-300/50 bg-amber-400/10 text-amber-200",
  DISPUTED: "border-rose-400/50 bg-rose-500/10 text-rose-300",
  REFUNDED: "border-slate-400/40 bg-white/5 text-slate-300",
};

export default function DGMatchTicket({
  ticket,
  viewerUserId,
  onJoinMatch,
  href,
  joinPending = false,
  onDelete,
  deletePending = false,
}: {
  ticket: MatchTicketData;
  viewerUserId?: string;
  /** Admin-only: when provided, shows a delete control. */
  onDelete?: (ticketId: string) => void;
  deletePending?: boolean;
  onJoinMatch?: (matchId: string) => void;
  /** Link to the dynamic match ticket page (/matches/[id]). */
  href?: string;
  joinPending?: boolean;
}) {
  const [shareNote, setShareNote] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const matchId = ticket.match_id || ticket.id;
  const p1Tag = displayTag(ticket.player1_gamertag);
  const p2Tag = ticket.player2_gamertag ? displayTag(ticket.player2_gamertag) : null;
  const hasOpponent = Boolean(ticket.player2_id && p2Tag);
  const stake = Number(ticket.wager_cb || 0);
  const isSettled = ticket.status === "settled";
  const isClosed = isSettled || ticket.status === "refunded";
  const lockedInStone = Boolean(ticket.locked_in_stone_at) && ticket.status !== "refunded";

  const [odds1, odds2] = hasOpponent
    ? matchOdds(Number(ticket.player1_sr ?? 500), Number(ticket.player2_sr ?? 500))
    : [null, null];

  const statusLabel =
    ticket.status === "settled"
      ? "SETTLED"
      : ticket.status === "refunded"
      ? "REFUNDED"
      : ticket.status === "verifying"
      ? "VERIFYING"
      : ticket.status === "disputed"
      ? "DISPUTED"
      : hasOpponent
      ? "LIVE"
      : "OPEN";

  const title = ((ticket.game_title || "").trim() && !/^open challenge$/i.test((ticket.game_title || "").trim()))
    ? ticket.game_title.trim()
    : `${p1Tag}'s ${ticket.match_type || "Open Challenge"}`;

  const region = regionLabel(ticket.player1_hometown);
  const platformLine = [ticket.platform?.trim().toUpperCase(), region.region, region.place].filter(Boolean).join(" • ") || "ANY PLATFORM";
  const code = ticket.ticket_code || `DG-${matchId.slice(0, 8).toUpperCase()}`;
  const viewerIsHost = Boolean(viewerUserId) && viewerUserId === ticket.player1_id;
  const viewerResult = isSettled && viewerUserId ? (ticket.winner_id === viewerUserId ? "WON" : ticket.player1_id === viewerUserId || ticket.player2_id === viewerUserId ? "LOST" : null) : null;

  async function shareTicket() {
    const url = href ? new URL(href, window.location.origin).toString() : window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title, text: `${title} on Dream Galaxy`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShareNote("Ticket link copied");
    } catch {
      setShareNote("Could not share this ticket");
    }
    window.setTimeout(() => setShareNote(""), 2500);
  }

  function CompetitorRow({
    tag, avatar, tier, sr, odds, won, score, record,
  }: {
    tag: string; avatar?: string | null; tier?: string | null; sr: number; odds: SideOdds | null; won: boolean; score?: number | null; record?: string | null;
  }) {
    return (
      <div className={`flex items-center gap-2 px-2.5 py-2 ${won ? "bg-[#19f08a]/10" : ""}`}>
        <TicketAvatar avatar={avatar} tag={tag} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-extrabold leading-tight text-white">{tag}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${tierTone(tier)}`}>
              {tierLabel(tier)} • {Number(sr).toLocaleString("en-US")} SR
            </span>
            {record ? <span className="text-[11px] text-slate-400">{record}</span> : null}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <OddsBadge odds={odds} />
          <span className="rounded-md border border-white/10 bg-black/40 px-2.5 py-1 text-base font-black text-white">
            {stake.toLocaleString("en-US")} <span className={won ? "text-[#19f08a]" : "text-[#19f08a]"}>CB</span>
          </span>
          {isSettled ? (
            <span className={`text-[10px] font-extrabold uppercase tracking-wider ${won ? "text-[#19f08a]" : "text-slate-500"}`}>
              {won ? "Winner" : "Final"}
              {score !== null && score !== undefined ? ` • ${score}` : ""}
            </span>
          ) : null}
        </div>
      </div>
    );
  }

  const joinable = !hasOpponent && !isClosed && !viewerIsHost && Boolean(viewerUserId) && Boolean(onJoinMatch) && Boolean(ticket.match_id);

  return (
    <article
      aria-label={`Match ticket ${code}: ${title}`}
      className="relative mx-auto w-full max-w-xs min-w-0 overflow-hidden rounded-2xl border border-[#8a6bff]/40 bg-[#0b0f1d] text-white shadow-[0_0_40px_-14px_rgba(138,107,255,0.55)]"
    >
      <header className="relative px-4 pb-3 pt-4 text-center">
        <div className="mx-auto flex size-9 items-center justify-center rounded-xl border border-[#8a6bff]/60 bg-gradient-to-br from-[#2a1f5c] to-[#10234a] text-sm font-black tracking-tighter text-cyan-200 shadow-[0_0_16px_rgba(138,107,255,0.5)]">
          DG
        </div>
        <h2 className="mt-2 text-balance text-base font-black uppercase leading-tight tracking-tight break-words">{title}</h2>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider ${STATUS_STYLE[statusLabel] ?? STATUS_STYLE.OPEN}`}>
            {statusLabel === "LIVE" ? <span className="size-1.5 animate-pulse rounded-full bg-[#19f08a]" aria-hidden="true" /> : null}
            {statusLabel} • NOT FOR FAME
          </span>
          {region.pill ? (
            <span className="rounded-full border border-white/20 bg-white/5 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-200">
              {region.pill}
            </span>
          ) : null}
          {ticket.is_promoted ? (
            <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
              Promoted
            </span>
          ) : null}
        </div>
        {lockedInStone ? (
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-amber-300/50 bg-amber-400/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-200">
            {isSettled ? <CheckCheck className="size-3.5" aria-hidden="true" /> : <Lock className="size-3.5" aria-hidden="true" />}
            {isSettled ? "Ticket completed" : "Ticket locked in stone"}
          </p>
        ) : null}
      </header>

      <div className="relative" role="separator" aria-hidden="true">
        <span className="absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-[#05070f]" />
        <span className="absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full bg-[#05070f]" />
        <div className="mx-6 border-t-2 border-dashed border-white/20" />
      </div>

      <div className="space-y-3 px-3 pb-3 pt-3">
        <p className="mx-auto w-fit max-w-full truncate rounded-full border border-white/15 bg-white/5 px-3 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-300">
          Ticket No: {code}
        </p>

        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <CompetitorRow
            tag={p1Tag}
            avatar={ticket.player1_avatar}
            tier={ticket.player1_tier}
            sr={Number(ticket.player1_sr ?? 500)}
            odds={odds1}
            won={isSettled && ticket.winner_id === ticket.player1_id}
            score={ticket.player1_score}
            record={ticket.player1_record}
          />
          <div className="relative flex items-center justify-center py-0.5">
            <span className="absolute inset-x-0 top-1/2 h-px bg-white/10" aria-hidden="true" />
            <span className="relative rounded-md border border-cyan-300/40 bg-[#0b0f1d] px-2.5 py-0.5 text-xs font-black tracking-widest text-cyan-200">VS</span>
          </div>
          {hasOpponent && p2Tag ? (
            <CompetitorRow
              tag={p2Tag}
              avatar={ticket.player2_avatar}
              tier={ticket.player2_tier}
              sr={Number(ticket.player2_sr ?? 500)}
              odds={odds2}
              won={isSettled && Boolean(ticket.winner_id) && ticket.winner_id === ticket.player2_id}
              score={ticket.player2_score}
              record={ticket.player2_record}
            />
          ) : (
            <div className="flex items-center gap-3 px-3.5 py-4">
              <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-cyan-300/40 text-xl font-black text-cyan-300/70">?</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-cyan-200">Open challenger slot</p>
                <p className="text-xs text-slate-400">Matching {stake.toLocaleString("en-US")} CB locks this ticket in stone.</p>
              </div>
              <span className="rounded-md border border-white/10 bg-black/40 px-2.5 py-1 text-base font-black text-white">
                {stake.toLocaleString("en-US")} <span className="text-[#19f08a]">CB</span>
              </span>
            </div>
          )}
        </div>

        <dl className="divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] text-xs">
          {[
            ["Format", ticket.match_type?.trim() || "Open duel"],
            ["Stakes", `${stake.toLocaleString("en-US")} CB`],
            ["Reward", `+${SR_WIN_AWARD} SR & #BR`],
            ["Platform", platformLine],
          ].map(([label, value]) => (
            <div key={label} className="grid grid-cols-[4.5rem_1fr] gap-2 px-3 py-1.5">
              <dt className="font-semibold uppercase tracking-wide text-slate-400">{label}</dt>
              <dd className="truncate text-right font-bold uppercase tracking-wide text-slate-100">{value}</dd>
            </div>
          ))}
          <div className="px-3 py-2">
            <Barcode seed={code} />
          </div>
        </dl>

        <div className="space-y-2.5">
          {joinable ? (
            <button
              type="button"
              disabled={joinPending}
              onClick={() => onJoinMatch?.(ticket.match_id!)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#19f08a] px-4 py-3.5 text-sm font-black uppercase tracking-wide text-[#04120b] shadow-[0_0_28px_rgba(25,240,138,0.4)] transition hover:bg-[#3dffa1] disabled:opacity-60"
            >
              <Video className="size-4" aria-hidden="true" />
              {joinPending ? "Joining..." : `Join arena • ${stake.toLocaleString("en-US")} CB`}
            </button>
          ) : href ? (
            <Link
              href={href}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#19f08a] px-4 py-3.5 text-sm font-black uppercase tracking-wide text-[#04120b] shadow-[0_0_28px_rgba(25,240,138,0.4)] transition hover:bg-[#3dffa1]"
            >
              <Video className="size-4" aria-hidden="true" />
              {isClosed ? "View result" : hasOpponent ? "Watch live / Join arena" : "Open ticket"}
            </Link>
          ) : null}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={shareTicket}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold uppercase tracking-wide text-slate-100 transition hover:bg-white/10"
            >
              <Share2 className="size-3.5" aria-hidden="true" />
              Share
            </button>
            {onDelete ? (
              confirmDelete ? (
                <button
                  type="button"
                  disabled={deletePending}
                  onClick={() => onDelete(ticket.id)}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-400/60 bg-red-500/20 px-3 py-2 text-xs font-bold uppercase tracking-wide text-red-200 transition hover:bg-red-500/30 disabled:opacity-60"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  {deletePending ? "Deleting..." : "Confirm"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label={`Delete ticket ${code}`}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-red-400/30 bg-red-500/5 px-3 py-2 text-xs font-bold uppercase tracking-wide text-red-300 transition hover:bg-red-500/15"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Delete
                </button>
              )
            ) : null}
          </div>
          <p role="status" aria-live="polite" className="min-h-4 text-center text-[11px] text-cyan-200">
            {shareNote || (viewerResult ? `You ${viewerResult === "WON" ? "won" : "lost"} this ticket.` : "")}
          </p>
        </div>
      </div>
    </article>
  );
}

export { formatAmerican };
