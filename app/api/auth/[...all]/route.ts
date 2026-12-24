import { toNextJsHandler } from 'better-auth/next-js'
import { auth } from '@/lib/auth'
import { resolveConnectionString } from '@/lib/db/connection'

const { GET: authGET, POST: authPOST } = toNextJsHandler(auth)

// Sign-in/sign-up stay unavailable until the deployment has a database and an auth secret, and say so
// with a clear 503 instead of surfacing an internal better-auth error.
function accountsConfigured(): boolean {
  return Boolean(resolveConnectionString() && process.env.BETTER_AUTH_SECRET?.trim())
}

function notConfigured(): Response {
  return Response.json(
    { code: 'ACCOUNTS_NOT_CONFIGURED', message: 'Sign-in is not configured on this environment yet.' },
    { status: 503 },
  )
}

export function GET(request: Request) {
  if (!accountsConfigured()) return notConfigured()
  return authGET(request)
}

export function POST(request: Request) {
  if (!accountsConfigured()) return notConfigured()
  return authPOST(request)
}
