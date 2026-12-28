import { NextRequest } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { FintechError } from "@/lib/fintech/errors";
import { respond, readJson } from "@/lib/fintech/http";
import { ensureProfile } from "@/lib/fintech/profiles";
import { getOrCreateProfile } from "@/lib/profiles";

export const dynamic = "force-dynamic";

const COUNTRY_TO_LANG: Record<string, string> = {
  JP: "ja", ES: "es", MX: "es", AR: "es", CO: "es", CL: "es", PE: "es", BR: "pt", PT: "pt", FR: "fr", CA: "en",
  DE: "de", AT: "de", CH: "de", IT: "it", KR: "ko", CN: "zh", TW: "zh-TW", HK: "zh-TW", RU: "ru", SA: "ar", AE: "ar",
  EG: "ar", IN: "hi", TR: "tr", VN: "vi", TH: "th", ID: "id", PH: "tl", PL: "pl", NL: "nl", SE: "sv", NG: "en", GB: "en", US: "en",
};

// Languages the UI can render. RTL languages get dir="rtl" on the client.
const SUPPORTED_LANGUAGES = new Set([
  "en", "es", "pt", "fr", "de", "it", "ja", "ko", "zh", "zh-TW", "ru", "ar", "hi", "tr", "vi", "th", "id", "tl", "pl", "nl", "sv",
]);
const HOMETOWN_MAX = 80;

function detectVisitorLocale(req: NextRequest): { country: string; language: string } {
  const country = (req.headers.get("x-vercel-ip-country") || "").toUpperCase();
  if (country && COUNTRY_TO_LANG[country]) return { country, language: COUNTRY_TO_LANG[country] };
  const acceptLang = req.headers.get("accept-language") || "";
  const primary = acceptLang.split(",")[0]?.trim().split("-")[0]?.toLowerCase();
  return { country: country || "US", language: primary && SUPPORTED_LANGUAGES.has(primary) ? primary : "en" };
}

/**
 * Signed-in: the saved hometown and language. Visitors (no session): a detected language so Sign-In renders in
 * the visitor's region before they log in. Never trusts a userId from the query string.
 */
export async function GET(req: NextRequest) {
  return respond(async () => {
    const detected = detectVisitorLocale(req);
    const user = await getSessionUser();
    if (!user) {
      return { hometown: "", preferredLanguage: "auto", detectedLanguage: detected.language, country: detected.country, signedIn: false };
    }
    const { rows } = await pool.query<{ hometown: string | null; preferred_language: string | null }>(
      `SELECT hometown, preferred_language FROM user_profiles WHERE user_id = $1 LIMIT 1`,
      [user.id],
    );
    const saved = rows[0]?.preferred_language;
    // SQL user_profiles.hometown is kept in sync on save; fall back to the saved City, State for older accounts.
    let hometown = rows[0]?.hometown ?? "";
    if (!hometown) {
      const profile = await getOrCreateProfile(user).catch(() => null);
      hometown = [profile?.city, profile?.state].filter(Boolean).join(", ");
    }
    return {
      hometown,
      preferredLanguage: saved || "auto",
      detectedLanguage: saved || detected.language,
      country: detected.country,
      signedIn: true,
    };
  });
}

/** Saves the signed-in user's hometown and/or preferred UI language. Changes only the caller's own profile. */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const user = await getSessionUser();
    if (!user) throw new FintechError(401, "Sign in required.", "unauthenticated");
    const body = await readJson(req);

    const hasHometown = typeof body.hometown === "string";
    const hometown = hasHometown ? (body.hometown as string).trim() : null;
    if (hometown !== null && hometown.length > HOMETOWN_MAX) {
      throw new FintechError(400, `Hometown must be ${HOMETOWN_MAX} characters or fewer.`, "invalid_input");
    }

    const hasLanguage = typeof body.preferredLanguage === "string";
    const language = hasLanguage ? (body.preferredLanguage as string) : null;
    if (language !== null && language !== "auto" && !SUPPORTED_LANGUAGES.has(language)) {
      throw new FintechError(400, "Unsupported language.", "invalid_input");
    }

    if (!hasHometown && !hasLanguage) throw new FintechError(400, "Nothing to save.", "invalid_input");

    // Brand-new accounts get a real, unique profile (and wallet) from the shared helper on first save.
    await ensureProfile({ id: user.id, name: user.name, email: user.email });
    const { rows } = await pool.query(
      `UPDATE user_profiles
       SET hometown = CASE WHEN $2::boolean THEN NULLIF($1, '') ELSE hometown END,
           preferred_language = CASE WHEN $4::boolean AND $3 <> 'auto' THEN $3 WHEN $4::boolean THEN NULL ELSE preferred_language END,
           updated_at = now()
       WHERE user_id = $5
       RETURNING hometown, preferred_language`,
      [hometown ?? "", hasHometown, language ?? "", hasLanguage, user.id],
    );
    return { profile: { hometown: rows[0]?.hometown ?? "", preferredLanguage: rows[0]?.preferred_language ?? "auto" } };
  });
}
