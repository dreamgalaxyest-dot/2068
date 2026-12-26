import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/fintech/http";
import { FintechError } from "@/lib/fintech/errors";

export const dynamic = "force-dynamic";

const ALLOWED_PLATFORMS = ["youtube", "instagram", "tiktok", "kick", "twitch", "capcut"] as const;

const PLATFORM_WEBHOOKS: Record<string, string | undefined> = {
  youtube: process.env.DG_YOUTUBE_WEBHOOK_URL,
  instagram: process.env.DG_INSTAGRAM_WEBHOOK_URL,
  tiktok: process.env.DG_TIKTOK_WEBHOOK_URL,
  kick: process.env.DG_KICK_WEBHOOK_URL,
  twitch: process.env.DG_TWITCH_WEBHOOK_URL,
  capcut: process.env.DG_CAPCUT_WEBHOOK_URL,
};

export async function POST(req: NextRequest) {
  try {
    // Only an admin can dispatch broadcasts; anyone else would be able to post to the company channels.
    await requireAdmin();
    const {
      platforms = [],
      caption,
      shareUrl = "https://www.dreamgalaxyest.com",
      commanderName = "Alien AI",
    } = await req.json();

    if (!Array.isArray(platforms) || platforms.length === 0 || !caption) {
      return NextResponse.json(
        { error: "Select at least one platform and enter broadcast copy." },
        { status: 400 }
      );
    }

    const invalid = platforms.filter((p: unknown) => typeof p !== "string" || !ALLOWED_PLATFORMS.includes(p.toLowerCase() as (typeof ALLOWED_PLATFORMS)[number]));
    if (invalid.length) {
      return NextResponse.json({ error: `Unknown platform: ${String(invalid[0])}` }, { status: 400 });
    }

    const results: Record<string, string> = {};

    await Promise.all(
      platforms.map(async (plat: string) => {
        const key = plat.toLowerCase();
        const webhookUrl = PLATFORM_WEBHOOKS[key];

        if (!webhookUrl) {
          // Nothing was posted: say so, so an unconnected channel is never reported as sent.
          results[key] = `Not sent: no webhook set (add DG_${key.toUpperCase()}_WEBHOOK_URL)`;
          return;
        }

        try {
          const res = await fetch(webhookUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              platform: key,
              brand: "DreamGalaxyEst",
              dispatchedBy: commanderName,
              caption,
              shareUrl,
              timestamp: new Date().toISOString(),
            }),
            signal: AbortSignal.timeout(10_000),
          });
          results[key] = res.ok ? "Sent" : `Failed (webhook returned ${res.status})`;
        } catch {
          results[key] = "Failed (webhook unreachable)";
        }
      })
    );

    return NextResponse.json({ ok: true, results });
  } catch (error: any) {
    if (error instanceof FintechError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json(
      { error: error.message || "Social broadcast failed" },
      { status: 500 }
    );
  }
}
