"use client";

import React, { useEffect, useMemo, useState } from "react";

// Same thresholds as lib/fintech/policy.ts (ARENA_RANK_TIERS), so the preview matches the server result.
const TIER_STEPS: { tier: string; min: number }[] = [
  { tier: "God", min: 3100 },
  { tier: "King", min: 2700 },
  { tier: "Prince", min: 2300 },
  { tier: "Knight", min: 1900 },
  { tier: "Nobleman", min: 1500 },
  { tier: "Commoner", min: 1100 },
  { tier: "Beggar", min: 0 },
];

// Points -> CB doubles; CB -> points halves. Matches lib/fintech/conversion-rates.ts.
const CB_PER_POINT = 2;

function calculateTierPreview(totalPoints: number): string {
  return (TIER_STEPS.find((t) => totalPoints >= t.min) ?? TIER_STEPS[TIER_STEPS.length - 1]).tier;
}

export default function CloutBucksEconomyHub({ userId }: { userId: string }) {
  const [srPoints, setSrPoints] = useState<number>(0);
  const [brPoints, setBrPoints] = useState<number>(0);
  const [currentTier, setCurrentTier] = useState<string>("Bronze");
  const [availableCb, setAvailableCb] = useState<number>(0);
  const [escrowCb, setEscrowCb] = useState<number>(0);

  // Two-Way Converter State
  const [direction, setDirection] = useState<"points_to_cb" | "cb_to_points">("points_to_cb");
  const [convertAmount, setConvertAmount] = useState<number>(100);
  const [converting, setConverting] = useState(false);

  // Peer-to-Peer Gifting State
  const [recipientTag, setRecipientTag] = useState("");
  const [giftAmount, setGiftAmount] = useState<number>(50);
  const [giftNote, setGiftNote] = useState("");
  const [gifting, setGifting] = useState(false);

  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadBalances = async () => {
    if (!userId) return;
    const res = await fetch(`/api/wallet/economy`);
    const data = await res.json();
    if (data.profile) {
      setSrPoints(Number(data.profile.sr_points || 0));
      setBrPoints(Number(data.profile.br_points || 0));
      setCurrentTier(data.profile.tier || "Bronze");
    }
    if (data.wallet) {
      setAvailableCb(Number(data.wallet.cloutbucks_balance || 0));
      setEscrowCb(Number(data.wallet.escrow_wager_balance || 0));
    }
  };

  useEffect(() => {
    loadBalances();
  }, [userId]);

  const totalPoints = srPoints + brPoints;

  // Live Preview of Remaining Points & Resulting 7-Tier Rank
  const preview = useMemo(() => {
    const amt = Math.max(0, Math.floor(Number(convertAmount) || 0));
    if (direction === "points_to_cb") {
      // Spend points, receive 2 CB per point.
      const spent = Math.min(amt, totalPoints);
      const remaining = totalPoints - spent;
      return {
        remainingPoints: remaining,
        projectedTier: calculateTierPreview(remaining),
        resultingCb: availableCb + spent * CB_PER_POINT,
      };
    } else {
      // Spend CB, receive 1 point per 2 CB (half rate). Only whole points are granted.
      const spendCb = Math.min(amt, Math.floor(availableCb));
      const points = Math.floor(spendCb / CB_PER_POINT);
      const nextTotal = totalPoints + points;
      return {
        remainingPoints: nextTotal,
        projectedTier: calculateTierPreview(nextTotal),
        resultingCb: availableCb - spendCb,
      };
    }
  }, [direction, convertAmount, totalPoints, availableCb]);

  const handleConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    setConverting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/wallet/economy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "convert",
          requestId: crypto.randomUUID().replace(/-/g, ""),
          direction,
          amount: convertAmount,
          rate: 1.0,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Conversion failed");

      setSrPoints(Number(data.sr_points));
      setBrPoints(Number(data.br_points));
      setCurrentTier(data.tier);
      setAvailableCb(Number(data.cloutbucks_balance));
      setStatusMsg({
        type: "ok",
        text: `Conversion complete! Updated Rank: ${data.tier} (${Number(data.sr_points) + Number(data.br_points)} SR+BR).`,
      });
    } catch (err: any) {
      setStatusMsg({ type: "err", text: err.message });
    } finally {
      setConverting(false);
    }
  };

  const handleGift = async (e: React.FormEvent) => {
    e.preventDefault();
    setGifting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/wallet/economy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "gift",
          requestId: crypto.randomUUID().replace(/-/g, ""),
          recipientGamertag: recipientTag,
          amountCb: giftAmount,
          note: giftNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gift transfer failed");

      setAvailableCb((prev) => Math.max(0, prev - Number(giftAmount)));
      setRecipientTag("");
      setGiftNote("");
      setStatusMsg({
        type: "ok",
        text: `Sent ${giftAmount} CB to ${recipientTag}!`,
      });
    } catch (err: any) {
      setStatusMsg({ type: "err", text: err.message });
    } finally {
      setGifting(false);
    }
  };

  return (
    <div className="space-y-6 text-white">
      {/* Synced Available vs Escrow CloutBucks Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-amber-400/35 bg-[#0a0f1d] p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Available Wallet Balance (CloutBucks)
          </p>
          <p className="mt-1 text-2xl font-black text-amber-300">
            {availableCb.toLocaleString()} CB
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">100% In-Universe Currency</p>
        </div>

        <div className="rounded-2xl border border-cyan-400/35 bg-[#0a0f1d] p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Escrow Wallet Balance (Wagered)
          </p>
          <p className="mt-1 text-2xl font-black text-cyan-300">
            {escrowCb.toLocaleString()} CB
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Locked in Active Matches</p>
        </div>

        <div className="rounded-2xl border border-emerald-400/35 bg-[#0a0f1d] p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            7-Tier Standing ({currentTier})
          </p>
          <p className="mt-1 text-2xl font-black text-emerald-400">
            {totalPoints.toLocaleString()} pts
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {srPoints} SR (Skill) + {brPoints} BR (Backing)
          </p>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl border p-3 text-xs font-semibold ${
            statusMsg.type === "ok"
              ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-300"
              : "border-rose-400/40 bg-rose-500/10 text-rose-300"
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Two-Way SR+BR <-> CloutBucks Converter */}
        <form
          onSubmit={handleConvert}
          className="space-y-4 rounded-2xl border border-white/10 bg-[#090d16] p-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-extrabold text-white">
              Two-Way SR+BR ⇄ CloutBucks Converter
            </h3>
            <button
              type="button"
              onClick={() =>
                setDirection((d) => (d === "points_to_cb" ? "cb_to_points" : "points_to_cb"))
              }
              className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-xs font-extrabold text-cyan-300 hover:bg-cyan-500/25"
            >
              ⇄ Flip Direction
            </button>
          </div>

          <p className="text-xs text-slate-400">
            {direction === "points_to_cb"
              ? "Convert SR + BR points into CloutBucks (CB). Dropping below a tier threshold adjusts your rank immediately."
              : "Convert CloutBucks (CB) back into SR + BR points to climb the 7-tier ladder."}
          </p>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-400">
              {direction === "points_to_cb" ? "Points to Convert (SR + BR)" : "CloutBucks to Convert (CB)"}
            </label>
            <input
              type="number"
              min={1}
              value={convertAmount}
              onChange={(e) => setConvertAmount(Math.max(1, Number(e.target.value)))}
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm font-bold text-white"
            />
          </div>

          {/* Live Tier Math Preview */}
          <div className="rounded-xl border border-white/10 bg-black/50 p-3 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>Remaining SR + BR Points:</span>
              <span className="font-bold text-white">{preview.remainingPoints.toLocaleString()} pts</span>
            </div>
            <div className="mt-1 flex justify-between text-slate-300">
              <span>Projected 7-Tier Rank:</span>
              <span
                className={`font-extrabold ${
                  preview.projectedTier !== currentTier ? "text-amber-300" : "text-emerald-400"
                }`}
              >
                {currentTier} → {preview.projectedTier}
              </span>
            </div>
            <div className="mt-1 flex justify-between text-slate-300">
              <span>Projected CloutBucks:</span>
              <span className="font-bold text-amber-300">{preview.resultingCb.toLocaleString()} CB</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={converting}
            className="w-full rounded-xl bg-cyan-500 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {converting
              ? "Processing..."
              : direction === "points_to_cb"
              ? `Convert ${convertAmount} Pts → ${convertAmount} CB`
              : `Convert ${convertAmount} CB → ${convertAmount} Pts`}
          </button>
        </form>

        {/* Peer-to-Peer CloutBucks gifting */}
        <form
          onSubmit={handleGift}
          className="space-y-4 rounded-2xl border border-white/10 bg-[#090d16] p-5"
        >
          <h3 className="text-base font-extrabold text-white">Gift CloutBucks to a Player</h3>
          <p className="text-xs text-slate-400">Send CB directly to another player by their gamertag.</p>

          <div>
            <label htmlFor="gift-recipient" className="block text-xs font-bold uppercase text-slate-400">
              Recipient Gamertag
            </label>
            <input
              id="gift-recipient"
              type="text"
              value={recipientTag}
              onChange={(e) => setRecipientTag(e.target.value)}
              required
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <div>
            <label htmlFor="gift-amount" className="block text-xs font-bold uppercase text-slate-400">
              Amount (CB)
            </label>
            <input
              id="gift-amount"
              type="number"
              min={1}
              value={giftAmount}
              onChange={(e) => setGiftAmount(Math.max(1, Number(e.target.value)))}
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm font-bold text-amber-300"
            />
          </div>

          <div>
            <label htmlFor="gift-note" className="block text-xs font-bold uppercase text-slate-400">
              Note (optional)
            </label>
            <input
              id="gift-note"
              type="text"
              value={giftNote}
              onChange={(e) => setGiftNote(e.target.value)}
              maxLength={140}
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
            />
          </div>

          <button
            type="submit"
            disabled={gifting || !recipientTag.trim()}
            className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {gifting ? "Sending..." : `Send ${giftAmount} CB`}
          </button>
        </form>
      </div>
    </div>
  );
}

