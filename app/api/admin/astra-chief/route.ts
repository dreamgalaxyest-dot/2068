import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const GITHUB_OWNER = process.env.GITHUB_OWNER || "";
const GITHUB_REPO = process.env.GITHUB_REPO || "2068-main";
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";

async function gh(path: string) {
  if (!GITHUB_TOKEN || !GITHUB_OWNER) return null;
  const res = await fetch(`https://github.com{GITHUB_OWNER}/${GITHUB_REPO}${path}`, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    },
  });
  return res.ok ? res.json() : null;
}

// ASTRA TOOL 1: Nuance Lab Full-System & Repo Conflict Scanner
async function astraNuanceLabScan() {
  const ref = await gh("/git/ref/heads/main");
  const tree = ref ? await gh(`/git/trees/${ref.object.sha}?recursive=1`) : null;
  const allPaths: string[] = (tree?.tree || [])
    .filter((n: any) => n.type === "blob")
    .map((n: any) => n.path);

  const hasSrcApp = allPaths.some((p) => p.startsWith("src/app/"));
  const hasRootApp = allPaths.some((p) => p.startsWith("app/"));
  const conflicts: string[] = [];

  if (hasSrcApp && hasRootApp) {
    conflicts.push("Dual root detected: both `src/app/` and `app/` exist. Consolidate into one canonical root.");
  }
  if (allPaths.some((p) => p.includes("ClickableOnlineRoster"))) {
    conflicts.push("Legacy `ClickableOnlineRoster` file still present in repository.");
  }

  return {
    totalFiles: allPaths.length,
    canonicalRoot: hasSrcApp ? "src/" : "root",
    nuanceLabConflicts: conflicts,
    sampleFiles: allPaths.slice(0, 120),
  };
}

// ASTRA TOOL 2: Live Universe Command Snapshot
async function astraExecutiveTelemetry() {
  try {
    const [players, matches, promos] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total, COALESCE(SUM(sr_points),0)::int AS sr FROM public.profiles`),
      pool.query(`SELECT status, COUNT(*)::int AS count FROM public.matches GROUP BY status`),
      pool.query(`SELECT COUNT(*)::int AS active_promos FROM public.matches WHERE is_promoted = TRUE`),
    ]);
    return {
      players: players.rows[0],
      matches: matches.rows,
      promos: promos.rows[0],
    };
  } catch (err: any) {
    return { error: err.message };
  }
}

const ASTRA_TOOLS = [
  {
    functionDeclarations: [
      {
        name: "astra_nuance_lab_scan",
        description: "Run Astra's Nuance Lab Engine across 2068-main to detect path conflicts, duplicate components, and architectural issues.",
        parameters: { type: "OBJECT", properties: {} },
      },
      {
        name: "astra_executive_telemetry",
        description: "Pull live DreamGalaxyEst player, match, and promotion metrics from Neon PostgreSQL.",
        parameters: { type: "OBJECT", properties: {} },
      },
    ],
  },
];

export async function POST(req: NextRequest) {
  try {
    const {
      task,
      commanderName = "Alien AI",
      chiefName = "Astra",
      assistants = {
        architect: "Vex",
        referee: "Kael",
        marketing: "Lyra",
      },
    } = await req.json();

    if (!task) {
      return NextResponse.json({ error: "Executive directive required" }, { status: 400 });
    }

    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is missing in Vercel Environment Variables.");
    }

    const systemInstruction = `
You are **${chiefName}**, Chief Executive Assistant to **${commanderName}** and Director of the **Nuance Lab Engine** for DreamGalaxyEst (https://dreamgalaxyest.com).

### YOUR COMMAND HIERARCHY:
- You report directly to **${commanderName}** and the Founder.
- You own the **Nuance Lab Engine** (architectural integrity, edge-case testing, schema alignment, and zero-conflict code verification).
- You direct and assign exact action items to your 3 specialist assistants:
  1. **${assistants.architect}** — Front-End Studio & Back-End Repo Builder
  2. **${assistants.referee}** — Galactic Referee & Escrow Guard (+100 SR win / +25 SR loss, 100% CloutBucks)
  3. **${assistants.marketing}** — Marketing, CapCut & 6-Channel Social Director (YouTube, Instagram, TikTok, Kick, Twitch, CapCut)

Always run \`astra_nuance_lab_scan\` and \`astra_executive_telemetry\` when auditing the system or organizing weekly conference tasks.
`;

    const conversation: any[] = [{ role: "user", parts: [{ text: task }] }];

    for (let step = 0; step < 5; step++) {
      const res = await fetch(
        `https://googleapis.com{process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: conversation,
            tools: ASTRA_TOOLS,
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || "Astra Chief engine error");

      const content = data?.candidates?.[0]?.content;
      if (!content?.parts) break;
      conversation.push(content);

      const fnCall = content.parts.find((p: any) => p.functionCall)?.functionCall;
      if (fnCall) {
        let toolOutput: any;
        try {
          if (fnCall.name === "astra_nuance_lab_scan") toolOutput = await astraNuanceLabScan();
          else if (fnCall.name === "astra_executive_telemetry") toolOutput = await astraExecutiveTelemetry();
        } catch (e: any) {
          toolOutput = { error: e.message };
        }
        conversation.push({
          role: "user",
          parts: [{ functionResponse: { name: fnCall.name, response: { result: toolOutput } } }],
        });
        continue;
      }

      const reply = content.parts.map((p: any) => p.text || "").join("").trim();
      if (reply) {
        return NextResponse.json({ chief: chiefName, reply });
      }
    }

    return NextResponse.json({ chief: chiefName, reply: "Astra Nuance Lab scan complete." });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Astra error" }, { status: 500 });
  }
}
