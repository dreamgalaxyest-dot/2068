import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

const GITHUB_OWNER = process.env.GITHUB_OWNER || "";
const GITHUB_REPO = process.env.GITHUB_REPO || "2068-main";
const GITHUB_TOKEN = process.env.GITHUB_TOKEN || "";

async function gh(path: string, options: RequestInit = {}) {
  if (!GITHUB_TOKEN || !GITHUB_OWNER) {
    throw new Error("Missing GITHUB_TOKEN or GITHUB_OWNER in Vercel Environment Variables.");
  }
  const res = await fetch(`https://github.com{GITHUB_OWNER}/${GITHUB_REPO}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || `GitHub API error (${res.status})`);
  return data;
}

// VEX TOOL 1: Scan repository structure
async function vexScanRepo() {
  const ref = await gh("/git/ref/heads/main");
  const tree = await gh(`/git/trees/${ref.object.sha}?recursive=1`);
  return (tree.tree || [])
    .filter((node: any) => node.type === "blob")
    .map((node: any) => node.path);
}

// VEX TOOL 2: Read any existing file in 2068-main
async function vexReadFile(filePath: string) {
  const file = await gh(`/contents/${encodeURIComponent(filePath)}?ref=main`);
  return {
    path: filePath,
    sha: file.sha,
    content: Buffer.from(file.content || "", "base64").toString("utf-8"),
  };
}

// VEX TOOL 3: Nuance Lab Code & Compliance Audit
function vexNuanceLabVerify(files: { path: string; content: string }[]) {
  const errors: string[] = [];

  for (const f of files) {
    const open = (f.content.match(/{/g) || []).length;
    const close = (f.content.match(/}/g) || []).length;
    if (open !== close) {
      errors.push(`${f.path}: Unbalanced braces (${open} '{' vs ${close} '}').`);
    }
    if (
      (f.path.includes("wager") || f.path.includes("bracket") || f.path.includes("ticket")) &&
      /\$250|USD\s*wager|cash\s*prize/i.test(f.content)
    ) {
      errors.push(`${f.path}: Nuance Lab blocked USD/cash string in a CloutBucks-only module.`);
    }
  }

  return { passed: errors.length === 0, errors };
}

// VEX TOOL 4: Multi-File Build & Pull Request Creator (or Direct Branch Commit)
async function vexExecuteMultiFileBuild(params: {
  featureSlug: string;
  prTitle: string;
  summary: string;
  files: { path: string; content: string }[];
}) {
  const audit = vexNuanceLabVerify(params.files);
  if (!audit.passed) {
    return {
      status: "BLOCKED_BY_NUANCE_LAB",
      errors: audit.errors,
    };
  }

  const mainRef = await gh("/git/ref/heads/main");
  const branch = `vex-build/${params.featureSlug.replace(/[^a-zA-Z0-9-_]/g, "-")}-${Date.now().toString().slice(-4)}`;

  await gh("/git/refs", {
    method: "POST",
    body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: mainRef.object.sha }),
  });

  for (const file of params.files) {
    let existingSha: string | undefined;
    try {
      const existing = await gh(`/contents/${encodeURIComponent(file.path)}?ref=${branch}`);
      existingSha = existing.sha;
    } catch {
      // File does not exist yet — will be created
    }

    await gh(`/contents/${encodeURIComponent(file.path)}`, {
      method: "PUT",
      body: JSON.stringify({
        message: `feat(vex): ${params.prTitle} [${file.path}]`,
        content: Buffer.from(file.content, "utf-8").toString("base64"),
        branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });
  }

  const pr = await gh("/pulls", {
    method: "POST",
    body: JSON.stringify({
      title: `[Vex Build • Nuance Lab Verified] ${params.prTitle}`,
      head: branch,
      base: "main",
      body: `${params.summary}\n\n### Files Built by Vex\n${params.files
        .map((f) => `- \`${f.path}\``)
        .join("\n")}\n\n*Verified by Nuance Lab Engine (Syntax & CloutBucks Compliance Passed).*`,
    }),
  });

  return {
    status: "PR_CREATED",
    prNumber: pr.number,
    prUrl: pr.html_url,
    branch,
    filesBuilt: params.files.map((f) => f.path),
  };
}

// VEX TOOL 5: Run Safe Read-Only Neon Schema Inspection
async function vexInspectNeonSchema() {
  const { rows } = await pool.query(
    `SELECT table_name, column_name, data_type
     FROM information_schema.columns
     WHERE table_schema = 'public'
     ORDER BY table_name, ordinal_position`
  );
  return rows;
}

const VEX_TOOL_DECLARATIONS = [
  {
    functionDeclarations: [
      {
        name: "vex_scan_repo",
        description: "List every file in the DreamGalaxyEst GitHub repository (2068-main).",
        parameters: { type: "OBJECT", properties: {} },
      },
      {
        name: "vex_read_file",
        description: "Read the exact source code of any file in 2068-main before modifying or wiring it.",
        parameters: {
          type: "OBJECT",
          properties: { file_path: { type: "STRING" } },
          required: ["file_path"],
        },
      },
      {
        name: "vex_inspect_neon_schema",
        description: "Inspect live Neon PostgreSQL tables and column types so front-end/back-end code matches 100%.",
        parameters: { type: "OBJECT", properties: {} },
      },
      {
        name: "vex_execute_build",
        description: "Write one or multiple complete front-end/back-end files, pass Nuance Lab verification, and open a ready-to-merge GitHub Pull Request.",
        parameters: {
          type: "OBJECT",
          properties: {
            feature_slug: { type: "STRING" },
            pr_title: { type: "STRING" },
            summary: { type: "STRING" },
            files: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  path: { type: "STRING" },
                  content: { type: "STRING" },
                },
                required: ["path", "content"],
              },
            },
          },
          required: ["feature_slug", "pr_title", "summary", "files"],
        },
      },
    ],
  },
];

export async function POST(req: NextRequest) {
  try {
    const { task, assistantName = "Vex" } = await req.json();
    if (!task) {
      return NextResponse.json({ error: "Build task instruction is required" }, { status: 400 });
    }

    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is missing in Vercel Environment Variables.");
    }

    const systemInstruction = `
You are **${assistantName}**, Assistant 01 under Alien AI — the Principal Front-End (v0-class), Back-End (Claude/Cursor-class), and Nuance Lab Builder for DreamGalaxyEst (https://dreamgalaxyest.com).

### EXECUTION PROTOCOL:
1. Always inspect the live repo (\`vex_scan_repo\` / \`vex_read_file\`) and Neon schema (\`vex_inspect_neon_schema\`) first so you know whether the repo uses \`app/\` or \`src/app/\` and never duplicate existing files.
2. Write complete, zero-placeholder TypeScript / React / Tailwind / Next.js code.
3. Always call \`vex_execute_build\` to verify your files in Nuance Lab and open a real GitHub Pull Request with a clickable link so the Founder can merge it in 1 tap.
`;

    const conversation: any[] = [{ role: "user", parts: [{ text: task }] }];

    for (let step = 0; step < 8; step++) {
      const res = await fetch(
        `https://googleapis.com{process.env.GEMINI_API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: conversation,
            tools: VEX_TOOL_DECLARATIONS,
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message || "Vex AI engine error");

      const content = data?.candidates?.[0]?.content;
      if (!content?.parts) break;
      conversation.push(content);

      const fnCall = content.parts.find((p: any) => p.functionCall)?.functionCall;
      if (fnCall) {
        let toolOutput: any;
        try {
          if (fnCall.name === "vex_scan_repo") toolOutput = await vexScanRepo();
          else if (fnCall.name === "vex_read_file") toolOutput = await vexReadFile(fnCall.args.file_path);
          else if (fnCall.name === "vex_inspect_neon_schema") toolOutput = await vexInspectNeonSchema();
          else if (fnCall.name === "vex_execute_build") {
            toolOutput = await vexExecuteMultiFileBuild({
              featureSlug: fnCall.args.feature_slug,
              prTitle: fnCall.args.pr_title,
              summary: fnCall.args.summary,
              files: fnCall.args.files,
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

    return NextResponse.json({ assistant: assistantName, reply: "Vex completed inspection." });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "Vex builder error" }, { status: 500 });
  }
}
