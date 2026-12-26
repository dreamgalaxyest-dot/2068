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
    const status = searchParams.get("status"); // optional: 'open' | 'locked_in_escrow' | 'settled'

    const conditions: string[] = [];
    const values: any[] = [];

    if (userId) {
      values.push(userId);
      conditions.push(`(player1_id = $${values.length} OR player2_id = $${values.length})`);
    }

    if (status) {
      values.push(status);
      conditions.push(`status = $${values.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const { rows } = await pool.query(
      `SELECT * FROM public.match_tickets_view ${whereClause} ORDER BY created_at DESC LIMIT 100`,
      values
    );

    return NextResponse.json({ tickets: rows });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to load match tickets" },
      { status: 500 }
    );
  }
}
