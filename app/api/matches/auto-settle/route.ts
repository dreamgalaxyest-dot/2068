import { FintechError } from "@/lib/fintech/errors";
import { requireAdmin, respond } from "@/lib/fintech/http";

export const dynamic = "force-dynamic";

/**
 * Ticket settlement is not wired to the new schema yet. The repo already settles arena matches through
 * lib/fintech/settlement.ts (locked escrow, payout, SR/BR), and that is the path to use. This endpoint is
 * admin-only and returns a clear error until the SR reward rule is decided.
 */
export async function POST() {
  return respond(async () => {
    await requireAdmin();
    throw new FintechError(
      501,
      "Automatic ticket settlement is not enabled yet. Settle the match from the admin match tools.",
      "not_implemented",
    );
  });
}
