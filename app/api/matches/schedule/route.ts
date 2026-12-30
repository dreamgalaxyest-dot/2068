import { NextRequest } from "next/server";
import { pool } from "@/lib/db";
import { FintechError } from "@/lib/fintech/errors";
import { respond, readJson } from "@/lib/fintech/http";
import { getSessionUser, isAdmin } from "@/lib/session";
import { parseWagerCb } from "@/lib/social/wagers";

export const dynamic = "force-dynamic";

export const DAILY_MATCH_CAP = 100;
const SITE = "https://www.dreamgalaxyest.com";

// Share slug: short, URL-safe, derived from the match id so it is stable and unguessable enough for a link.
const slugFor = (id: string) => id.replace(/-/g, "").slice(0, 10);

/** Open days for the next two weeks (capacity view) and the signed-in user's hometown and SR. */
export async function GET() {
  return respond(async () => {
    const user = await getSessionUser();
    const capacity = await pool.query(
      `SELECT scheduled_date::text AS scheduled_date, booked_count, remaining_slots, is_maxed_out
       FROM daily_match_capacity ORDER BY scheduled_date ASC`,
    );
    let profile = null;
    if (user) {
      const { rows } = await pool.query(
        `SELECT user_id AS id, username AS gamertag, hometown, skill_rating AS sr_points, rank_tier AS tier
         FROM user_profiles WHERE user_id = $1 LIMIT 1`,
        [user.id],
      );
      profile = rows[0] ?? null;
    }
    return { days: capacity.rows, profile, dailyCap: DAILY_MATCH_CAP };
  });
}

/**
 * Schedules one match for the signed-in player. A player may hold at most one scheduled match per ISO week,
 * and a day stops accepting bookings at DAILY_MATCH_CAP. The day is checked and the slot is inserted under
 * a per-day advisory lock, so concurrent bookings cannot overshoot the cap.
 */
export async function POST(req: NextRequest) {
  return respond(async () => {
    const user = await getSessionUser();
    if (!user) throw new FintechError(401, "Sign in required.", "unauthenticated");
    const body = await readJson(req);

    const gameTitle = typeof body.gameTitle === "string" ? body.gameTitle.trim().slice(0, 80) : "";
    const matchType = typeof body.matchType === "string" && body.matchType.trim() ? body.matchType.trim().slice(0, 60) : "1v1 Ranked Duel";
    const wagerCb = parseWagerCb(body.wagerCb);
    // Promotion is a paid placement. Admins get it directly; everyone else is promoted by the verified
    // Stripe webhook (lib/promotions.ts) after the $10 payment link is paid.
    const isPromoted = body.isPromoted === true && isAdmin(user);
    const scheduledDate = typeof body.scheduledDate === "string" ? body.scheduledDate : "";
    if (!gameTitle || !/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) {
      throw new FintechError(400, "Game title and a YYYY-MM-DD date are required.", "invalid_input");
    }
    const day = new Date(`${scheduledDate}T00:00:00Z`);
    if (Number.isNaN(day.getTime())) throw new FintechError(400, "Invalid date.", "invalid_input");
    const today = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00Z");
    if (day < today) throw new FintechError(400, "Pick today or a later date.", "invalid_input");
    if (day.toISOString().slice(0, 10) !== scheduledDate) throw new FintechError(400, "Invalid date.", "invalid_input");
    if (day.getTime() - today.getTime() > 14 * 86_400_000) {
      throw new FintechError(400, "Matches can be scheduled up to two weeks ahead.", "invalid_input");
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // One booking writer per day at a time, so the cap check and insert are one step.
      // Player lock first, then day lock, always in this order: two bookings by one player on different days
      // can no longer both pass the once-per-week check.
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`match-user:${user.id}`]);
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`match-day:${scheduledDate}`]);

      // One match per player per ISO week (Monday-Sunday).
      const weekClash = await client.query(
        `SELECT 1 FROM match_schedule_slots
         WHERE user_id = $1 AND date_trunc('week', scheduled_for::timestamp) = date_trunc('week', $2::timestamp)
         LIMIT 1`,
        [user.id, scheduledDate],
      );
      if (weekClash.rowCount) throw new FintechError(409, "You already have a match scheduled this week.", "weekly_limit");

      const booked = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM match_schedule_slots WHERE scheduled_for = $1`,
        [scheduledDate],
      );
      if ((booked.rows[0]?.n ?? 0) >= DAILY_MATCH_CAP) {
        throw new FintechError(409, `${scheduledDate} is fully booked (${DAILY_MATCH_CAP}/${DAILY_MATCH_CAP}).`, "day_full");
      }

      const matchId = crypto.randomUUID();
      const slug = slugFor(matchId);
      await client.query(
        `INSERT INTO match_schedule_slots (match_id, user_id, scheduled_for, game_title) VALUES ($1, $2, $3, $4)`,
        [matchId, user.id, scheduledDate, gameTitle],
      );
      // The scheduled match is an open DraftKings-style ticket until an opponent is paired.
      await client.query(
        `INSERT INTO match_tickets
           (match_id, game_title, match_type, platform, player1_id, player2_id, wager_cloutbucks, scheduled_for, is_promoted, promo_share_slug)
         VALUES ($1, $2, $3, '', $4, NULL, $5, $6, $7, $8)
         ON CONFLICT (match_id) DO NOTHING`,
        [matchId, gameTitle, matchType, user.id, wagerCb, scheduledDate, isPromoted, slug],
      );
      await client.query("COMMIT");

      return {
        match: { id: matchId, game_title: gameTitle, scheduled_for: scheduledDate, promo_share_slug: slug },
        promoted: isPromoted,
        shareUrl: `${SITE}/matches/${matchId}?ref=${slug}`,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  });
}
