import { toNextJsHandler } from 'better-auth/next-js'
import { getAuth, isAuthConfigured } from '@/lib/auth'

let handlers: ReturnType<typeof toNextJsHandler> | null = null

function authHandlers() {
  handlers ??= toNextJsHandler(getAuth())
  return handlers
}

// Sign-in/sign-up stay unavailable until the deployment has a database and an auth secret, and say so
// with a clear 503 instead of surfacing an internal better-auth error.
function notConfigured(): Response {
  return Response.json(
    { code: 'ACCOUNTS_NOT_CONFIGURED', message: 'Sign-in is not configured on this environment yet.' },
    { status: 503 },
  )
}

export function GET(request: Request) {
  if (!isAuthConfigured()) return notConfigured()
  return authHandlers().GET(request)
}

export function POST(request: Request) {
  if (!isAuthConfigured()) return notConfigured()
  return authHandlers().POST(request)
}
