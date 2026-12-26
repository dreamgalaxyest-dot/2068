import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");

    const capacityRes = await pool.query(
      `SELECT scheduled_date::text, booked_count, remaining_slots, is_maxed_out
       FROM public.daily_match_capacity
       WHERE scheduled_date >= CURRENT_DATE
       ORDER BY scheduled_date ASC`
    );

    let profileInfo = null;
    if (userId) {
      const profRes = await pool.query(
        `SELECT id, gamertag, hometown, sr_points, tier FROM public.profiles WHERE id = $1 LIMIT 1`,
        [userId]
      );
      profileInfo = profRes.rows[0] || null;
    }

    return NextResponse.json({
      days: capacityRes.rows,
      profile: profileInfo,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load schedule availability" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const client = await pool.connect();
  try {
    const body = await req.json();
    const {
      player1Id,
      gameTitle,
      matchType = "1v1 Ranked Duel",
      scheduledDate,
      wagerCb = 0,
      isPromoted = false,
      promoPaymentProvider = null,
    } = body;

    if (!player1Id || !gameTitle || !scheduledDate) {
      return NextResponse.json(
        { error: "Player, game title, and scheduled date are required" },
        { status: 400 }
      );
    }

    const wagerNum = Math.max(0, Number(wagerCb) || 0);

    await client.query("BEGIN");

    if (wagerNum > 0) {
      const walletRes = await client.query(
        `SELECT cloutbucks_balance FROM public.wallets WHERE user_id = $1 FOR UPDATE`,
        [player1Id]
      );
      const bal = Number(walletRes.rows[0]?.cloutbucks_balance || 0);
      if (bal < wagerNum) {
        throw new Error("Insufficient available CloutBucks (CB) balance for this wager");
      }

      await client.query(
        `UPDATE public.wallets
         SET cloutbucks_balance = cloutbucks_balance - $1,
             escrow_wager_balance = escrow_wager_balance + $1,
             updated_at = NOW()
         WHERE user_id = $2`,
        [wagerNum, player1Id]
      );
    }

    const insertRes = await client.query(
      `INSERT INTO public.matches (
        game_title, match_type, scheduled_date, player1_id, wager_cb, status,
        is_promoted, promo_paid_amount_usd, promo_payment_provider
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *`,
      [
        gameTitle,
        matchType,
        scheduledDate,
        player1Id,
        wagerNum,
        wagerNum > 0 ? "locked_in_escrow" : "open",
        Boolean(isPromoted),
        isPromoted ? 10.0 : 0.0,
        isPromoted ? promoPaymentProvider || "stripe" : null,
      ]
    );

    await client.query("COMMIT");

    const match = insertRes.rows[0];
    const shareUrl = match.promo_share_slug
      ? `https://dreamgalaxyest.com{match.id}?ref=${match.promo_share_slug}`
      : `https://dreamgalaxyest.com{match.id}`;

    return NextResponse.json({ match, shareUrl });
  } catch (error: any) {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: error.message || "Could not schedule match" },
      { status: 400 }
    );
  } finally {
    client.release();
  }
}
