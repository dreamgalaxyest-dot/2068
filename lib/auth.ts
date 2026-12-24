import { betterAuth } from 'better-auth'
import { twoFactor } from 'better-auth/plugins'
import { passkey } from '@better-auth/passkey'
import { pool } from '@/lib/db'
import { resolveConnectionString } from '@/lib/db/connection'
import { renderActionEmail, sendEmail } from '@/lib/email'

function createAuth() {
  return betterAuth({
  database: pool,
  plugins: [twoFactor({ issuer: 'Dream Galaxy EST' }), passkey({ rpName: 'Dream Galaxy EST' })],
  databaseHooks: {
    session: {
      create: {
        // Only the newest session per account stays valid (enforced in getSessionUser). Tell the player when
        // a second device signs in so an unexpected login is noticed.
        after: async (session) => {
          try {
            const others = await pool.query('SELECT 1 FROM session WHERE "userId" = $1 AND id <> $2 LIMIT 1', [
              session.userId,
              session.id,
            ])
            if (others.rowCount) {
              await pool.query(
                `INSERT INTO notifications ("userId", type, title, message, link)
                 VALUES ($1, 'system', 'New sign-in detected', 'You signed in on a new device. Other devices were signed out. If this was not you, change your password in Settings.', '/profile')`,
                [session.userId],
              )
            }
          } catch (error) {
            console.error('[auth] session notice failed', error)
          }
        },
      },
    },
  },
  baseURL:
    process.env.BETTER_AUTH_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}`
        : process.env.V0_RUNTIME_URL),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    // Not awaited, so response timing never reveals whether an account exists.
    sendResetPassword: async ({ user, url }) => {
      void (async () => {
        const sent = await sendEmail({
          to: user.email,
          subject: 'Reset your Dream Galaxy EST password',
          text: `Someone asked to reset the password for your Dream Galaxy EST account.\n\nChoose a new password (link expires in 1 hour):\n${url}\n\nIf this was not you, ignore this email. Your password will not change.`,
          html: renderActionEmail({
            heading: 'Reset your password',
            intro: 'Someone asked to reset the password for your Dream Galaxy EST account. The link expires in 1 hour.',
            buttonLabel: 'Choose a new password',
            url,
            footnote: 'If this was not you, ignore this email. Your password will not change.',
          }),
        })
        // Without an email provider, surface the link in server logs during development only.
        if (!sent && process.env.NODE_ENV === 'development') {
          console.log(`[auth] Password reset link for ${user.email}: ${url}`)
        }
      })()
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60 * 24,
    sendVerificationEmail: async ({ user, url }) => {
      void (async () => {
        const sent = await sendEmail({
          to: user.email,
          subject: 'Verify your Dream Galaxy EST email',
          text: `Confirm this email address for your Dream Galaxy EST account (link expires in 24 hours):\n${url}\n\nIf you did not create an account, ignore this email.`,
          html: renderActionEmail({
            heading: 'Verify your email',
            intro: 'Confirm this address to secure your Dream Galaxy EST account. The link expires in 24 hours.',
            buttonLabel: 'Verify email',
            url,
            footnote: 'If you did not create an account, you can ignore this email.',
          }),
        })
        if (!sent && process.env.NODE_ENV === 'development') {
          console.log(`[auth] Verification link for ${user.email}: ${url}`)
        }
      })()
    },
  },
  trustedOrigins: [
    ...(process.env.NODE_ENV === 'development'
      ? [
          'http://localhost:3000',
          ...(process.env.V0_RUNTIME_URL ? [process.env.V0_RUNTIME_URL] : []),
          ...(process.env.V0_DEV_APP_URL ? [process.env.V0_DEV_APP_URL] : []),
          ...(process.env.V0_BUILD_URL ? [process.env.V0_BUILD_URL] : []),
          ...(process.env.V0_SANDBOX_URL ? [process.env.V0_SANDBOX_URL] : []),
        ]
      : []),
    ...(process.env.NODE_ENV === 'production'
      ? [
          ...(process.env.VERCEL_URL ? [`https://${process.env.VERCEL_URL}`] : []),
          ...(process.env.VERCEL_PROJECT_PRODUCTION_URL
            ? [`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`]
            : []),
          // Custom domains are not always the value of the two variables above, and a request from an origin
          // that is not listed here is rejected with a 403, which blocks sign-up and sign-in.
          'https://dreamgalaxyest.com',
          'https://www.dreamgalaxyest.com',
          ...(process.env.BETTER_AUTH_TRUSTED_ORIGINS
            ? process.env.BETTER_AUTH_TRUSTED_ORIGINS.split(',')
                .map((origin) => origin.trim())
                .filter((origin) => origin.startsWith('https://'))
            : []),
        ]
      : []),
  ],
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  ...(process.env.NODE_ENV === 'development'
    ? {
        advanced: {
          // Required by the cross-site preview iframe. Without these
          // attributes, login succeeds but the next request appears signed out.
          defaultCookieAttributes: {
            sameSite: 'none' as const,
            secure: true,
          },
        },
      }
    : {}),
  })
}

let authInstance: ReturnType<typeof createAuth> | null = null

/** Accounts need a real PostgreSQL connection and an explicit signing secret before Better Auth is created. */
export function isAuthConfigured(): boolean {
  return Boolean(resolveConnectionString() && process.env.BETTER_AUTH_SECRET?.trim())
}

export function getAuth() {
  if (!isAuthConfigured()) {
    throw new Error('Accounts are not configured: DATABASE_URL and BETTER_AUTH_SECRET are required.')
  }
  authInstance ??= createAuth()
  return authInstance
}
