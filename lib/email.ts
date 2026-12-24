import 'server-only'

/** Minimal mail delivery: configured via RESEND_API_KEY, otherwise logs and reports not configured. */
export function isEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)
}

export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  if (!isEmailConfigured()) {
    console.info('[email] not configured; skipping', subject)
    return false
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
    })
    return response.ok
  } catch (error) {
    console.error('[email] send failed', error)
    return false
  }
}
