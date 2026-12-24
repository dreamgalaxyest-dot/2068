import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

function notConfigured() {
  return NextResponse.json(
    {
      code: "ACCOUNTS_NOT_CONFIGURED",
      message: "Accounts are not available yet. The site owner needs to connect a database first.",
    },
    { status: 503 },
  );
}

async function handle(request: Request) {
  if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) {
    return notConfigured();
  }

  try {
    const [{ toNextJsHandler }, { auth }] = await Promise.all([
      import("better-auth/next-js"),
      import("@/lib/auth"),
    ]);
    const handlers = toNextJsHandler(auth);
    const method = request.method.toUpperCase();
    if (method === "GET") return handlers.GET(request);
    if (method === "POST") return handlers.POST(request);
    return NextResponse.json({ message: "Method not allowed" }, { status: 405 });
  } catch (error) {
    console.error("Auth request failed:", error);
    return NextResponse.json(
      {
        code: "AUTH_UNAVAILABLE",
        message: "The account service is temporarily unavailable. Please try again in a moment.",
      },
      { status: 503 },
    );
  }
}

export { handle as GET, handle as POST };
