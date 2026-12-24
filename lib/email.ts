import 'server-only'

export type OutgoingEmail = { to: string | string[]; subject: string; text: string; html?: string }

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Branded single-button email body. All interpolated values are escaped. */
export function renderActionEmail({
  heading,
  intro,
  buttonLabel,
  url,
  footnote,
}: {
  heading: string
  intro: string
  buttonLabel: string
  url: string
  footnote: string
}): string {
  const safeUrl = escapeHtml(url)
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#0b0d17;font-family:Arial,Helvetica,sans-serif;color:#e8e9f3">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="480" cellpadding="0" cellspacing="0" style="max-width:480px;background:#141829;border:1px solid #2a2f4a;border-radius:12px">
<tr><td style="padding:28px 28px 8px;font-size:12px;letter-spacing:2px;color:#d4af37;font-weight:bold">DREAM GALAXY EST</td></tr>
<tr><td style="padding:0 28px;font-size:22px;font-weight:bold;color:#ffffff">${escapeHtml(heading)}</td></tr>
<tr><td style="padding:12px 28px;font-size:15px;line-height:1.6;color:#b8bad0">${escapeHtml(intro)}</td></tr>
<tr><td style="padding:8px 28px 20px"><a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background:#8b5cf6;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;font-size:15px">${escapeHtml(buttonLabel)}</a></td></tr>
<tr><td style="padding:0 28px 8px;font-size:12px;line-height:1.5;color:#8a8ca6">Button not working? Paste this link into your browser:<br><span style="word-break:break-all">${safeUrl}</span></td></tr>
<tr><td style="padding:12px 28px 28px;font-size:12px;line-height:1.5;color:#8a8ca6">${escapeHtml(footnote)}</td></tr>
</table></td></tr></table></body></html>`
}

const RESEND_ENDPOINT = 'https://api.resend.com/emails'

export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim())
}

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
}

const DEFAULT_SENDER = 'Dream Galaxy EST <onboarding@resend.dev>'
const FREE_MAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'icloud.com', 'proton.me', 'protonmail.com'])

/** Resend only sends from domains verified in its dashboard, so a free-mail sender would be rejected on every message. */
function resolveSender(configured: string | undefined): string {
  const value = configured?.trim()
  if (!value) return DEFAULT_SENDER
  const domain = value.match(/@([^>\s]+)>?$/)?.[1]?.toLowerCase()
  if (!domain || FREE_MAIL_DOMAINS.has(domain)) {
    console.warn('[email] EMAIL_FROM uses a domain Resend cannot send from; using the default sender instead.')
    return DEFAULT_SENDER
  }
  return value
}

/**
 * Best-effort transactional email over Resend's REST API. It never throws: without RESEND_API_KEY the
 * message is skipped (in-app notifications still deliver) and a delivery failure is only logged, so a mail
 * outage can never block a ticket from being filed or answered.
 */
export async function sendEmail({ to, subject, text, html }: OutgoingEmail): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const recipients = (Array.isArray(to) ? to : [to]).map((r) => r.trim()).filter(Boolean)
  if (!apiKey || recipients.length === 0) return false

  const from = resolveSender(process.env.EMAIL_FROM)
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: recipients, subject, text, ...(html ? { html } : {}) }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) {
      console.error('[email] provider rejected message', res.status, (await res.text()).slice(0, 200))
      return false
    }
    return true
  } catch (error) {
    console.error('[email] delivery failed', error)
    return false
  }
}
