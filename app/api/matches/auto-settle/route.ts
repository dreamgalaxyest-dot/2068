import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      matchId,
      winnerId,
      player1Score = 0,
      player2Score = 0,
      verificationSource = "consensus", // 'webhook_api' | 'consensus' | 'auto_timeout' | 'ai_scoreboard'
    } = body;

    if (!matchId || !winnerId) {
      return NextResponse.json(
        { error: "matchId and winnerId are required to settle ticket" },
        { status: 400 }
      );
    }

    const { rows } = await pool.query(
      `SELECT public.settle_match_ticket($1, $2, $3, $4) AS settlement`,
      [matchId, winnerId, Number(player1Score) || 0, Number(player2Score) || 0]
    );

    return NextResponse.json({
      ...rows[0].settlement,
      verificationSource,
      srAwardedWinner: 100,
      srAwardedLoser: 25,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to settle match ticket" },
      { status: 400 }
    );
  }
}
