import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

// GET: Fetch player's live CloutBucks (Available + Escrow), SR points, BR points & 7-Tier Rank
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const [profileRes, walletRes] = await Promise.all([
      pool.query(
        `SELECT id, gamertag, sr_points, br_points, tier FROM public.profiles WHERE id = $1 LIMIT 1`,
        [userId]
      ),
      pool.query(
        `SELECT cloutbucks_balance, escrow_wager_balance FROM public.wallets WHERE user_id = $1 LIMIT 1`,
        [userId]
      ),
    ]);

    return NextResponse.json({
      profile: profileRes.rows[0] || null,
      wallet: walletRes.rows[0] || { cloutbucks_balance: 0, escrow_wager_balance: 0 },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load wallet economy" },
      { status: 500 }
    );
  }
}

// POST: Execute Peer-to-Peer CB Gifting OR Two-Way SR+BR <-> CB Conversion
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, userId } = body;

    if (!userId || !action) {
      return NextResponse.json({ error: "userId and action are required" }, { status: 400 });
    }

    if (action === "gift") {
      const { recipientGamertag, amountCb, note = "" } = body;
      const numericAmount = Number(amountCb);
      if (!recipientGamertag || !numericAmount || numericAmount <= 0) {
        return NextResponse.json(
          { error: "Valid recipient gamertag and CloutBucks amount required" },
          { status: 400 }
        );
      }

      const { rows } = await pool.query(
        `SELECT public.gift_cloutbucks($1, $2, $3, $4) AS result`,
        [userId, recipientGamertag.trim(), numericAmount, note]
      );
      return NextResponse.json(rows[0].result);
    }

    if (action === "convert") {
      const { direction, amount, rate = 1.0 } = body;
      const intAmount = Math.floor(Number(amount));
      if (!["points_to_cb", "cb_to_points"].includes(direction) || intAmount <= 0) {
        return NextResponse.json(
          { error: "Valid conversion direction and positive amount required" },
          { status: 400 }
        );
      }

      const { rows } = await pool.query(
        `SELECT public.convert_points_and_cloutbucks($1, $2, $3, $4) AS result`,
        [userId, direction, intAmount, Number(rate) || 1.0]
      );
      return NextResponse.json(rows[0].result);
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Transaction failed" },
      { status: 400 }
    );
  }
}
