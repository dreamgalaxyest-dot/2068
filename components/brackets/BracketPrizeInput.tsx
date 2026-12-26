"use client";

import React from "react";

interface BracketPrizeInputProps {
  value: string | number;
  onChange: (value: string) => void;
}

export default function BracketPrizeInput({
  value,
  onChange,
}: BracketPrizeInputProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
          Prize (Optional)
        </label>
        <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
          CloutBucks (CB) Only • No Cash
        </span>
      </div>

      <div className="relative flex items-center">
        {/* CloutBucks (CB) Sign Badge replacing the old $ dollar sign */}
        <div className="pointer-events-none absolute left-3 flex items-center gap-1.5">
          <span className="flex h-6 w-6 items-center justify-center rounded-full border border-amber-400/60 bg-amber-500/20 text-[10px] font-black text-amber-300">
            CB
          </span>
        </div>

        <input
          type="number"
          min={0}
          step={10}
          inputMode="numeric"
          placeholder="250"
          value={value}
          onChange={(e) => {
            const sanitized = e.target.value.replace(/[^0-9]/g, "");
            onChange(sanitized);
          }}
          className="w-full rounded-xl border border-white/15 bg-slate-950 py-2.5 pl-12 pr-14 text-sm font-bold text-amber-300 placeholder-slate-500 focus:border-amber-400 focus:outline-none"
        />

        <span className="pointer-events-none absolute right-3.5 text-xs font-black uppercase tracking-wider text-amber-400/80">
          CB
        </span>
      </div>

      <p className="text-[11px] text-slate-400">
        All tournament prizes and wagers use strictly in-universe CloutBucks (CB).
      </p>
    </div>
  );
}
