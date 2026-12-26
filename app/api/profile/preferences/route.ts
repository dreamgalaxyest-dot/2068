import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const COUNTRY_TO_LANG: Record<string, string> = {
  JP: "ja",
  ES: "es",
  MX: "es",
  AR: "es",
  CO: "es",
  CL: "es",
  PE: "es",
  BR: "pt",
  PT: "pt",
  FR: "fr",
  CA: "en",
  DE: "de",
  AT: "de",
  CH: "de",
  IT: "it",
  KR: "ko",
  CN: "zh",
  TW: "zh-TW",
  HK: "zh-TW",
  RU: "ru",
  SA: "ar",
  AE: "ar",
  EG: "ar",
  IN: "hi",
  TR: "tr",
  VN: "vi",
  TH: "th",
  ID: "id",
  PH: "tl",
  PL: "pl",
  NL: "nl",
  SE: "sv",
  NG: "en",
  GB: "en",
  US: "en",
};

function detectVisitorLocale(req: NextRequest): { country: string; language: string } {
  const country = (req.headers.get("x-vercel-ip-country") || "").toUpperCase();
  if (country && COUNTRY_TO_LANG[country]) {
    return { country, language: COUNTRY_TO_LANG[country] };
  }

  const acceptLang = req.headers.get("accept-language") || "";
  const primary = acceptLang.split(",")[0]?.trim().split("-")[0]?.toLowerCase();
  return { country: country || "US", language: primary || "en" };
}

// GET: Auto-detect region language before login + load saved profile hometown & language
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    const detected = detectVisitorLocale(req);

    if (!userId) {
      return NextResponse.json({
        detectedCountry: detected.country,
        resolvedLanguage: detected.language,
        hometown: "",
      });
    }

    const { rows } = await pool.query(
      `SELECT id, gamertag, hometown, preferred_language FROM public.profiles WHERE id = $1 LIMIT 1`,
      [userId]
    );

    const profile = rows[0];
    const savedLang = profile?.preferred_language;
    const resolvedLanguage =
      savedLang && savedLang !== "auto" ? savedLang : detected.language;

    return NextResponse.json({
      detectedCountry: detected.country,
      resolvedLanguage,
      preferredLanguage: savedLang || "auto",
      hometown: profile?.hometown || "",
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load preferences" },
      { status: 500 }
    );
  }
}

// POST: Save player's Hometown and/or Preferred Language to Neon profiles
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, hometown, preferredLanguage } = body;

    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const { rows } = await pool.query(
      `UPDATE public.profiles
       SET hometown = COALESCE($1, hometown),
           preferred_language = COALESCE($2, preferred_language)
       WHERE id = $3
       RETURNING id, gamertag, hometown, preferred_language`,
      [
        typeof hometown === "string" ? hometown.trim() : null,
        typeof preferredLanguage === "string" ? preferredLanguage : null,
        userId,
      ]
    );

    return NextResponse.json({ profile: rows[0] || null });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to save preferences" },
      { status: 500 }
    );
  }
}
