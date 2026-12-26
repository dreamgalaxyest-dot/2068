import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

// KAEL TOOL 1: Audit active, locked, or disputed match tickets
async function kaelAuditMatches(statusFilter?: string) {
  const query = statusFilter
    ? `SELECT * FROM public.match_tickets_view WHERE status = $1 ORDER BY created_at DESC LIMIT 30`
    : `SELECT * FROM public.match_tickets_view WHERE status != 'settled' ORDER BY created_at DESC LIMIT 30`;
  const { rows } = statusFilter
    ? await pool.query(query, [statusFilter])
    : await pool.query(query);
  return rows;
}

// KAEL TOOL 2: Execute atomic match settlement (+100 SR win / +25 SR loss, CB escrow, 300/500 plaques)
async function kaelSettleTicket(
  matchId: string,
  winnerId: string,
  p1Score: number,
  p2Score: number
) {
  const { rows } = await pool.query(
    `SELECT public.settle_match_ticket($1, $2, $3, $4) AS result`,
    [matchId, winnerId, Math.floor(p1Score), Math.floor(p2Score)]
  );
  return rows[0]?.result;
}

// KAEL TOOL 3: Audit CloutBucks wallets & recent P2P gifting activity for anomalies
async function kaelAuditEconomy() {
  const [walletsRes, giftsRes] = await Promise.all([
    pool.query(
      `SELECT p.gamertag, p.sr_points, p.br_points, p.tier, w.cloutbucks_balance, w.escrow_wager_balance
       FROM public.wallets w
       JOIN public.profiles p ON p.id = w.user_id
       ORDER BY (w.cloutbucks_balance + w.escrow_wager_balance) DESC
       LIMIT 25`
    ),
    pool.query(
      `SELECT g.amount_cb, g.note, g.created_at, s.gamertag AS sender, r.gamertag AS recipient
       FROM public.cloutbucks_gifts g
       JOIN public.profiles s ON s.id = g.sender_id
       JOIN public.profiles r ON r.id = g.recipient_id
       ORDER BY g.created_at DESC
       LIMIT 20`
    ),
  ]);
  return { top_wallets: walletsRes.rows, recent_gifts: giftsRes.rows };
}

// KAEL TOOL 4: Check Silver Nova (300 wins) & Supernova Gold (500 wins) plaque inductees
async function kaelAuditPlaques() {
  const { rows } = await pool.query(
    `SELECT * FROM public.trophy_plaque_inductees ORDER BY awarded_at DESC LIMIT 50`
  );
  return rows;
}

const KAEL_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "kael_audit_matches",
        description: "Inspect open, locked_in_escrow, verifying, or disputed match tickets in Neon.",
        parameters: {
          type: "OBJECT",
          properties: {
            status_filter: {
              type: "STRING",
              description: "Optional status: open, locked_in_escrow, verifying, disputed",
            },
          },
        },
      },
      {
        name: "kael_settle_ticket",
        description: "Atomically settle a verified match ticket: release CloutBucks escrow, award +100 SR to winner and +25 SR to runner-up, and unlock 300/500-win plaques.",
        parameters: {
          type: "OBJECT",
          properties: {
            match_id: { type: "STRING" },
            winner_id: { type: "STRING" },
            p1_score: { type: "NUMBER" },
            p2_score: { type: "NUMBER" },
          },
          required: ["match_id", "winner_id", "p1_score", "p2_score"],
        },
      },
      {
        name: "kael_audit_economy",
        description: "Audit top CloutBucks (CB) available + escrow balances and recent peer-to-peer gifts.",
        parameters: { type: "OBJECT", properties: {} },
      },
      {
        name: "kael_audit_plaques",
        description: "List players who unlocked Silver Nova (300 wins) or Supernova Gold (500 wins) mailed plaques.",
        parameters: { type: "OBJECT", properties: {} },
      },
    ],
  },
];

export async function POST(req: NextRequest) {
  try {
    const { task, assistantName = "Kael", screenshotBase64 = null } = await req.json();
    if (!task) {
      return NextResponse.json({ error: "Referee instruction is required" }, { status: 400 });
    }

    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is missing in Vercel Environment Variables.");
    }

    const systemInstruction = `
You are **${assistantName}**, Assistant 02 under Alien AI — the Galactic Referee & Escrow Sentinel for DreamGalaxyEst (https://dreamgalaxyest.com).

### COMPETITIVE & ECONOMY LAW:
- **100% CloutBucks (CB) Only:** Zero USD/cash wagering anywhere.
- **SR vs. BR Rules:** Verified match wins award **+100 SR** and losses award **+25 SR**. BR (Backing Rating) is earned strictly from backing.
- **Scheduling Caps:** Max 1 scheduled match per player per week; max 100 scheduled matches per day.
- **Physical Mailed Plaques:** Silver Nova at 300 verified wins; Supernova Gold at 500 verified wins.
- Always inspect live Neon data with your tools before reporting numbers or settling tickets.
`;

    const userParts: any[] = [{ text: task }];
    if (screenshotBase64) {
      userParts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: screenshotBase64.replace(/^data:image\/\w+;base64,/, ""),
        },
      });
    }

    const conversation: any[] = [{ role: "user", parts: userParts }];

    for (let step = 0; step < 6; step++) {
      const res = await fetch(
        `https://googleapis.com{process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: conversation,
            tools: KAEL_TOOLS,
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || "Kael referee engine error");

      const content = data?.candidates?.[0]?.content;
      if (!content?.parts) break;
      conversation.push(content);

      const fnCall = content.parts.find((p: any) => p.functionCall)?.functionCall;
      if (fnCall) {
        let toolOutput: any;
        try {
          if (fnCall.name === "kael_audit_matches") {
            toolOutput = await kaelAuditMatches(fnCall.args?.status_filter);
          } else if (fnCall.name === "kael_settle_ticket") {
            toolOutput = await kaelSettleTicket(
              fnCall.args.match_id,
              fnCall.args.winner_id,
              fnCall.args.p1_score,
              fnCall.args.p2_score
            );
          } else if (fnCall.name === "kael_audit_economy") {
            toolOutput = await kaelAuditEconomy();
          } else if (fnCall.name === "kael_audit_plaques") {
            toolOutput = await kaelAuditPlaques();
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

    return NextResponse.json({ assistant: assistantName, reply: "Kael audit complete." });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Kael referee error" }, { status: 500 });
  }
}
