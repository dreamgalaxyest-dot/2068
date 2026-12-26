import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const CHANNEL_WEBHOOKS: Record<string, string | undefined> = {
  youtube: process.env.DG_YOUTUBE_WEBHOOK_URL,
  instagram: process.env.DG_INSTAGRAM_WEBHOOK_URL,
  tiktok: process.env.DG_TIKTOK_WEBHOOK_URL,
  kick: process.env.DG_KICK_WEBHOOK_URL,
  twitch: process.env.DG_TWITCH_WEBHOOK_URL,
  capcut: process.env.DG_CAPCUT_WEBHOOK_URL,
};

// LYRA TOOL 1: Fetch all paid $10/week promoted matches + top Supernova stars from Neon
async function lyraFetchPromoAndStars() {
  const [promoRes, starsRes] = await Promise.all([
    pool.query(
      `SELECT id, ticket_code, game_title, match_type, scheduled_date, wager_cb, promo_share_slug,
              player1_gamertag, player1_tier, player1_sr, player1_odds_tag,
              player2_gamertag, player2_tier, player2_sr, player2_odds_tag
       FROM public.match_tickets_view
       WHERE is_promoted = TRUE
       ORDER BY scheduled_date DESC
       LIMIT 15`
    ),
    pool.query(
      `SELECT gamertag, hometown, tier, sr_points, br_points, verified_wins, verified_losses
       FROM public.profiles
       ORDER BY sr_points DESC
       LIMIT 10`
    ),
  ]);

  const promotedWithLinks = promoRes.rows.map((m) => ({
    ...m,
    direct_backing_url: m.promo_share_slug
      ? `https://dreamgalaxyest.com{m.id}?ref=${m.promo_share_slug}`
      : `https://dreamgalaxyest.com{m.id}`,
  }));

  return {
    promoted_matches: promotedWithLinks,
    top_leaderboard_stars: starsRes.rows,
  };
}

// LYRA TOOL 2: Dispatch campaign copy & CapCut script across YouTube, Instagram, TikTok, Kick, Twitch & CapCut
async function lyraDispatchCampaign(params: {
  channels: string[];
  headline: string;
  caption: string;
  capcutScript?: string;
  shareUrl?: string;
}) {
  const deliveryReport: Record<string, string> = {};

  await Promise.all(
    params.channels.map(async (rawChannel) => {
      const ch = rawChannel.toLowerCase();
      const hookUrl = CHANNEL_WEBHOOKS[ch];
      if (!hookUrl) {
        deliveryReport[ch] =
          ch === "capcut"
            ? "CapCut 9:16 Edit Script Ready (Add DG_CAPCUT_WEBHOOK_URL in Vercel for auto-sync)"
            : "Campaign Ready (Add webhook URL in Vercel for 1-click auto-publish)";
        return;
      }

      const res = await fetch(hookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: ch,
          brand: "DreamGalaxyEst",
          headline: params.headline,
          caption: params.caption,
          capcutScript: params.capcutScript || "",
          shareUrl: params.shareUrl || "https://dreamgalaxyest.com",
          dispatchedAt: new Date().toISOString(),
        }),
      });

      deliveryReport[ch] = res.ok ? "Published Live" : `Webhook Error (${res.status})`;
    })
  );

  return deliveryReport;
}

const LYRA_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "lyra_fetch_promo_and_stars",
        description: "Pull live $10/week promoted matches (with direct-backing URLs) and top Supernova leaderboard players from Neon.",
        parameters: { type: "OBJECT", properties: {} },
      },
      {
        name: "lyra_dispatch_campaign",
        description: "Dispatch formatted promo posts and CapCut vertical edit scripts to YouTube, Instagram, TikTok, Kick, Twitch, and CapCut.",
        parameters: {
          type: "OBJECT",
          properties: {
            channels: {
              type: "ARRAY",
              items: { type: "STRING" },
              description: "Target channels: youtube, instagram, tiktok, kick, twitch, capcut",
            },
            headline: { type: "STRING" },
            caption: { type: "STRING" },
            capcut_script: { type: "STRING" },
            share_url: { type: "STRING" },
          },
          required: ["channels", "headline", "caption"],
        },
      },
    ],
  },
];

export async function POST(req: NextRequest) {
  try {
    const { task, assistantName = "Lyra" } = await req.json();
    if (!task) {
      return NextResponse.json({ error: "Marketing task instruction is required" }, { status: 400 });
    }

    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is missing in Vercel Environment Variables.");
    }

    const systemInstruction = `
You are **${assistantName}**, Assistant 03 under Alien AI — the Supreme Growth, CapCut & 6-Channel Social Media Director for DreamGalaxyEst (https://dreamgalaxyest.com), launching January 2027.

### YOUR 6 OFFICIAL COMPANY CHANNELS:
- **YouTube** (DreamGalaxyEst TV & Weekly Podcast)
- **Instagram** (@dreamgalaxyest Reels & Match Cards)
- **TikTok** (@dreamgalaxyest Viral Clips & Odds Breakdowns)
- **Kick** (https://kick.com Live Showdowns)
- **Twitch** (twitch.tv/dreamgalaxyest Live Streams)
- **CapCut** (Beat-synced 9:16 vertical video scripts, hook text overlays, and B-roll cues)

### MARKETING RULES:
- Always call \`lyra_fetch_promo_and_stars\` first so every podcast shoutout, CapCut script, and social post features real promoted matches, real gamertags, SR-based FAVORITE/UNDERDOG tags, and live direct-backing links.
- Never promote cash/USD gambling—highlight CloutBucks (CB), Bragging Rights (#BR), and $10/week Match Promote spotlights.
`;

    const conversation: any[] = [{ role: "user", parts: [{ text: task }] }];

    for (let step = 0; step < 6; step++) {
      const res = await fetch(
        `https://googleapis.com{process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: conversation,
            tools: LYRA_TOOLS,
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || "Lyra marketing engine error");

      const content = data?.candidates?.[0]?.content;
      if (!content?.parts) break;
      conversation.push(content);

      const fnCall = content.parts.find((p: any) => p.functionCall)?.functionCall;
      if (fnCall) {
        let toolOutput: any;
        try {
          if (fnCall.name === "lyra_fetch_promo_and_stars") {
            toolOutput = await lyraFetchPromoAndStars();
          } else if (fnCall.name === "lyra_dispatch_campaign") {
            toolOutput = await lyraDispatchCampaign({
              channels: fnCall.args.channels || [],
              headline: fnCall.args.headline,
              caption: fnCall.args.caption,
              capcutScript: fnCall.args.capcut_script,
              shareUrl: fnCall.args.share_url,
            });
          }
        } catch (toolErr: any) {
          toolOutput = { error: toolErr.message };
        }

        conversation.push({
          role: "user",
          parts: [{ functionResponse: { name: fnCall.name, response: { result: toolOutput } } }],
        });
        continue;
      }

      const finalReply = content.parts.map((p: any) => p.text || "").join("").trim();
      if (finalReply) {
        return NextResponse.json({
          assistant: assistantName,
          reply: finalReply,
        });
      }
    }

    return NextResponse.json({ assistant: assistantName, reply: "Lyra campaign ready." });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Lyra marketing error" }, { status: 500 });
  }
}
