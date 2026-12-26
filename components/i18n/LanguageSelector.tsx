"use client";

import React, { useEffect, useState } from "react";

export interface LanguageOption {
  code: string;
  label: string;
  nativeName: string;
  rtl?: boolean;
}

export const WORLD_LANGUAGES: LanguageOption[] = [
  { code: "auto", label: "Auto-Detect Region", nativeName: "Auto (Region)" },
  { code: "en", label: "English", nativeName: "English" },
  { code: "es", label: "Spanish", nativeName: "Español" },
  { code: "ja", label: "Japanese", nativeName: "日本語" },
  { code: "pt", label: "Portuguese", nativeName: "Português" },
  { code: "fr", label: "French", nativeName: "Français" },
  { code: "de", label: "German", nativeName: "Deutsch" },
  { code: "ko", label: "Korean", nativeName: "한국어" },
  { code: "zh", label: "Chinese (Simplified)", nativeName: "简体中文" },
  { code: "zh-TW", label: "Chinese (Traditional)", nativeName: "繁體中文" },
  { code: "ar", label: "Arabic", nativeName: "العربية", rtl: true },
  { code: "hi", label: "Hindi", nativeName: "हिन्दी" },
  { code: "it", label: "Italian", nativeName: "Italiano" },
  { code: "ru", label: "Russian", nativeName: "Русский" },
  { code: "tr", label: "Turkish", nativeName: "Türkçe" },
  { code: "vi", label: "Vietnamese", nativeName: "Tiếng Việt" },
  { code: "th", label: "Thai", nativeName: "ไทย" },
  { code: "id", label: "Indonesian", nativeName: "Bahasa Indonesia" },
  { code: "tl", label: "Filipino / Tagalog", nativeName: "Tagalog" },
  { code: "pl", label: "Polish", nativeName: "Polski" },
  { code: "nl", label: "Dutch", nativeName: "Nederlands" },
  { code: "sv", label: "Swedish", nativeName: "Svenska" },
  { code: "he", label: "Hebrew", nativeName: "עברית", rtl: true },
  { code: "ur", label: "Urdu", nativeName: "اردو", rtl: true },
  { code: "sw", label: "Swahili", nativeName: "Kiswahili" },
];

const RTL_CODES = new Set(["ar", "he", "ur", "fa"]);

export default function LanguageSelector({
  userId,
  compact = false,
  onLanguageChange,
}: {
  userId?: string;
  compact?: boolean;
  onLanguageChange?: (resolvedLang: string) => void;
}) {
  const [selectedCode, setSelectedCode] = useState<string>("auto");
  const [resolvedLang, setResolvedLang] = useState<string>("en");
  const [detectedCountry, setDetectedCountry] = useState<string>("");
  const [saving, setSaving] = useState(false);

  const applyDocumentLocale = (langCode: string) => {
    if (typeof document === "undefined") return;
    document.documentElement.lang = langCode;
    document.documentElement.dir = RTL_CODES.has(langCode) ? "rtl" : "ltr";
    localStorage.setItem("dg_resolved_language", langCode);
  };

  useEffect(() => {
    const localSaved =
      typeof window !== "undefined" ? localStorage.getItem("dg_preferred_language") : null;
    if (localSaved) setSelectedCode(localSaved);

    const query = userId ? `?userId=${encodeURIComponent(userId)}` : "";
    fetch(`/api/profile/preferences${query}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.detectedCountry) setDetectedCountry(data.detectedCountry);
        const pref = localSaved || data.preferredLanguage || "auto";
        setSelectedCode(pref);

        const activeLang =
          pref !== "auto" ? pref : data.resolvedLanguage || navigator.language.split("-")[0] || "en";
        setResolvedLang(activeLang);
        applyDocumentLocale(activeLang);
        if (onLanguageChange) onLanguageChange(activeLang);
      })
      .catch(() => {
        const fallback = navigator.language?.split("-")[0] || "en";
        setResolvedLang(fallback);
        applyDocumentLocale(fallback);
      });
  }, [userId]);

  const handleSelect = async (newCode: string) => {
    setSelectedCode(newCode);
    localStorage.setItem("dg_preferred_language", newCode);

    let nextResolved = newCode;
    if (newCode === "auto") {
      const res = await fetch("/api/profile/preferences");
      const data = await res.json();
      nextResolved = data.resolvedLanguage || navigator.language.split("-")[0] || "en";
    }

    setResolvedLang(nextResolved);
    applyDocumentLocale(nextResolved);
    if (onLanguageChange) onLanguageChange(nextResolved);

    if (userId) {
      setSaving(true);
      try {
        await fetch("/api/profile/preferences", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, preferredLanguage: newCode }),
        });
      } finally {
        setSaving(false);
      }
    }
  };

  return (
    <div
      className={`flex flex-wrap items-center gap-2.5 ${
        compact
          ? "rounded-xl border border-white/15 bg-slate-950/90 px-3 py-2"
          : "rounded-2xl border border-cyan-500/25 bg-[#090d16] p-4"
      }`}
    >
      <div className="flex items-center gap-2">
        <span className="text-base" aria-hidden="true">
          🌐
        </span>
        <div>
          <p className="text-xs font-extrabold text-white">
            {compact ? "Language" : "Platform & Profile Language"}
          </p>
          {!compact && (
            <p className="text-[11px] text-slate-400">
              Auto-detected region:{" "}
              <span className="font-bold text-cyan-300">
                {detectedCountry || "Global"} ({resolvedLang.toUpperCase()})
              </span>
            </p>
          )}
        </div>
      </div>

      <select
        aria-label="Select Language"
        value={selectedCode}
        onChange={(e) => handleSelect(e.target.value)}
        disabled={saving}
        className="ml-auto rounded-xl border border-white/15 bg-slate-950 px-3 py-1.5 text-xs font-bold text-cyan-200 focus:border-cyan-400 focus:outline-none"
      >
        {WORLD_LANGUAGES.map((lang) => (
          <option key={lang.code} value={lang.code}>
            {lang.nativeName} — {lang.label}
          </option>
        ))}
      </select>
    </div>
  );
}
