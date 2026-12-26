import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

// GET: Fetch all signed-in players active within the last 2 minutes across DreamGalaxyEst
export async function GET() {
  try {
    const { rows } = await pool.query(
      `SELECT id, gamertag, avatar_url, hometown, tier, sr_points,
              verified_wins, verified_losses, current_activity, last_seen_at
       FROM public.profiles
       WHERE last_seen_at >= NOW() - INTERVAL '2 minutes'
       ORDER BY
         CASE current_activity
           WHEN 'Go Live' THEN 1
           WHEN 'In Match' THEN 2
           WHEN 'In 1v1 Queue' THEN 3
           WHEN 'In Team Queue' THEN 4
           ELSE 5
         END,
         sr_points DESC
       LIMIT 200`
    );

    const queueCount = rows.filter((p) =>
      ["In 1v1 Queue", "In Team Queue"].includes(p.current_activity)
    ).length;

    return NextResponse.json({
      onlineCount: rows.length,
      queueCount,
      players: rows,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load active players" },
      { status: 500 }
    );
  }
}

// POST: Heartbeat update for current player's online status & live activity
export async function POST(req: NextRequest) {
  try {
    const { userId, activity = "Online" } = await req.json();
    if (!userId) {
      return NextResponse.json({ error: "userId is required" }, { status: 400 });
    }

    const validActivities = [
      "Online",
      "In 1v1 Queue",
      "In Team Queue",
      "In Match",
      "Go Live",
    ];
    const safeActivity = validActivities.includes(activity) ? activity : "Online";

    await pool.query(
      `UPDATE public.profiles
       SET last_seen_at = NOW(),
           current_activity = $1
       WHERE id = $2`,
      [safeActivity, userId]
    );

    return NextResponse.json({ ok: true, activity: safeActivity });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Heartbeat failed" },
      { status: 500 }
    );
  }
}
