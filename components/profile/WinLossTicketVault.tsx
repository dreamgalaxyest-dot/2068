"use client";

import React, { useEffect, useMemo, useState } from "react";
import DGMatchTicket, { MatchTicketData } from "@/components/matches/DGMatchTicket";

export default function WinLossTicketVault({ userId }: { userId: string }) {
  const [tickets, setTickets] = useState<MatchTicketData[]>([]);
  const [filter, setFilter] = useState<"ALL" | "WON" | "LOST">("ALL");
  const [gameFilter, setGameFilter] = useState<string>("ALL_GAMES");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    fetch(`/api/matches/tickets?mine=1&status=settled`)
      .then((res) => res.json())
      .then((data) => setTickets(data.tickets || []))
      .catch(() => setTickets([]))
      .finally(() => setLoading(false));
  }, [userId]);

  const games = useMemo(() => {
    const set = new Set(tickets.map((t) => t.game_title));
    return Array.from(set);
  }, [tickets]);

  const stats = useMemo(() => {
    const wins = tickets.filter((t) => t.winner_id === userId).length;
    const losses = tickets.length - wins;
    return { wins, losses, total: tickets.length };
  }, [tickets, userId]);

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      const won = t.winner_id === userId;
      if (filter === "WON" && !won) return false;
      if (filter === "LOST" && won) return false;
      if (gameFilter !== "ALL_GAMES" && t.game_title !== gameFilter) return false;
      return true;
    });
  }, [tickets, userId, filter, gameFilter]);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#090d16] p-4">
        <div>
          <h3 className="text-lg font-extrabold text-white">
            Official Win–Loss Ticket Vault
          </h3>
          <p className="text-xs text-slate-400">
            Verified Record:{" "}
            <span className="font-bold text-emerald-400">{stats.wins}W</span> –{" "}
            <span className="font-bold text-rose-400">{stats.losses}L</span> ({stats.total} Graded Tickets)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["ALL", "WON", "LOST"] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-extrabold uppercase transition ${
                filter === tab
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              {tab}
            </button>
          ))}

          {games.length > 0 && (
            <select
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value)}
              className="rounded-lg border border-white/15 bg-slate-950 px-3 py-1.5 text-xs text-white"
            >
              <option value="ALL_GAMES">All Games</option>
              {games.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-400">Loading verified match tickets...</p>
      ) : filteredTickets.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-6 text-center text-sm text-slate-400">
          No graded match tickets found for this filter yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredTickets.map((ticket) => (
            <DGMatchTicket key={ticket.id} ticket={ticket} viewerUserId={userId} />
          ))}
        </div>
      )}
    </section>
  );
}
