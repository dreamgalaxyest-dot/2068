import 'server-only'
import { FintechError } from '@/lib/fintech/errors'

const API = 'https://api.github.com'
const MAX_FILES_PER_PR = 10
const MAX_FILE_CHARS = 80_000
const MAX_READ_CHARS = 60_000

const WRITABLE_PREFIXES = ['app/', 'components/', 'lib/', 'hooks/'] as const
const WRITABLE_EXTENSION = /\.(ts|tsx|css)$/
// Money, auth, access control, the database layer and the assistants themselves need a human-written change.
const PROTECTED_PATHS = [
  /^app\/api\//,
  /^lib\/alien-ai\//,
  /^lib\/fintech\//,
  /^lib\/db\//,
  /^lib\/social\/(ticket-escrow|match-tickets|wagers|orbit)\.tsx?$/,
  /^lib\/(lobby|profiles|points|stats|account-deletion)\.tsx?$/,
  /^(middleware|proxy)\.tsx?$/,
  /^lib\/(auth|auth-client|session|roles|access|billing|payouts|stripe|stripe-env|stripe-runtime|crypto|rate-limit|account-lock)\.tsx?$/,
]
const SECRET_PATH = /(^|\/)(\.env[^/]*|[^/]*\.(pem|key|p12))$/i

type RepoConfig = { owner: string; repo: string; token: string; base: string }

function config(): RepoConfig {
  const owner = process.env.GITHUB_OWNER?.trim()
  const token = process.env.GITHUB_TOKEN?.trim()
  if (!owner || !token) {
    throw new FintechError(503, 'GitHub is not configured: set GITHUB_OWNER and GITHUB_TOKEN on the server.', 'not_configured')
  }
  return { owner, token, repo: process.env.GITHUB_REPO?.trim() || '2068', base: process.env.GITHUB_BASE_BRANCH?.trim() || 'main' }
}

export function isGithubConfigured(): boolean {
  return Boolean(process.env.GITHUB_OWNER?.trim() && process.env.GITHUB_TOKEN?.trim())
}

async function gh<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { owner, repo, token } = config()
  const res = await fetch(`${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${path}`, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
  const data = (await res.json().catch(() => null)) as (T & { message?: string }) | null
  if (!res.ok || data === null) {
    throw new FintechError(res.status === 404 ? 404 : 502, `GitHub request failed (${res.status})${data?.message ? `: ${data.message}` : ''}.`, 'github_error')
  }
  return data
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')

function assertSafeRelativePath(path: unknown): string {
  if (typeof path !== 'string' || !path || path.length > 200) throw new FintechError(400, 'Invalid file path.', 'invalid_input')
  if (path.startsWith('/') || path.includes('..') || path.includes('\\') || path.includes('//') || !/^[A-Za-z0-9._[\]()@/-]+$/.test(path)) {
    throw new FintechError(400, `Invalid file path: ${path.slice(0, 80)}`, 'invalid_input')
  }
  return path
}

export function assertWritablePath(raw: unknown): string {
  const path = assertSafeRelativePath(raw)
  if (SECRET_PATH.test(path)) throw new FintechError(400, `Refusing to write ${path}.`, 'protected_path')
  if (!WRITABLE_PREFIXES.some((p) => path.startsWith(p)) || !WRITABLE_EXTENSION.test(path)) {
    throw new FintechError(400, `${path} is outside the folders Vex may change (app, components, lib, hooks; .ts, .tsx, .css).`, 'protected_path')
  }
  if (PROTECTED_PATHS.some((re) => re.test(path))) {
    throw new FintechError(400, `${path} handles money, access or the assistants and needs a human-written change.`, 'protected_path')
  }
  return path
}

export async function listRepoPaths(): Promise<string[]> {
  const { base } = config()
  const tree = await gh<{ tree?: Array<{ type: string; path: string }>; truncated?: boolean }>(
    `/git/trees/${encodeURIComponent(base)}?recursive=1`,
  )
  return (tree.tree ?? []).filter((n) => n.type === 'blob' && !SECRET_PATH.test(n.path)).map((n) => n.path)
}

export async function readRepoFile(rawPath: unknown): Promise<{ path: string; truncated: boolean; content: string }> {
  const path = assertSafeRelativePath(rawPath)
  if (SECRET_PATH.test(path)) throw new FintechError(400, `Refusing to read ${path}.`, 'protected_path')
  const { base } = config()
  const file = await gh<{ type?: string; content?: string; encoding?: string }>(`/contents/${encodePath(path)}?ref=${encodeURIComponent(base)}`)
  if (file.type !== 'file' || file.encoding !== 'base64') throw new FintechError(400, `${path} is not a readable file.`, 'invalid_input')
  const content = Buffer.from(file.content ?? '', 'base64').toString('utf-8')
  return { path, truncated: content.length > MAX_READ_CHARS, content: content.slice(0, MAX_READ_CHARS) }
}

export type BuildFile = { path: string; content: string }

/** Static checks that catch the unsafe patterns we never accept; CI still has to type-check and test the pull request. */
export function auditFiles(files: BuildFile[]): string[] {
  const problems: string[] = []
  for (const { path, content } of files) {
    if (/^(<<<<<<<|>>>>>>>)/m.test(content)) problems.push(`${path}: contains merge-conflict markers.`)
    if (/rejectUnauthorized\s*:\s*false/.test(content)) problems.push(`${path}: disables TLS verification.`)
    if (/\beval\s*\(|new Function\s*\(/.test(content)) problems.push(`${path}: uses eval or new Function.`)
    if (/(sk_live_|sk_test_|AIza[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/.test(content)) {
      problems.push(`${path}: contains what looks like a hard-coded secret.`)
    }
    if (/(wager|bracket|ticket)/i.test(path) && /\$\s?\d+\s*(USD|cash)|USD\s*wager|cash\s*prize/i.test(content)) {
      problems.push(`${path}: mentions a cash wager or prize in a CloutBucks-only module.`)
    }
  }
  return problems
}

/** Opens a pull request on a new branch. Nothing is ever committed to the base branch. */
export async function openBuildPullRequest(input: {
  featureSlug: unknown
  title: unknown
  summary: unknown
  files: unknown
  requestedBy: string
}) {
  if (!Array.isArray(input.files) || input.files.length === 0 || input.files.length > MAX_FILES_PER_PR) {
    throw new FintechError(400, `Send between 1 and ${MAX_FILES_PER_PR} files.`, 'invalid_input')
  }
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 120) : ''
  if (!title) throw new FintechError(400, 'A pull request title is required.', 'invalid_input')
  const summary = typeof input.summary === 'string' ? input.summary.slice(0, 4000) : ''

  const files: BuildFile[] = input.files.map((f) => {
    const { path, content } = (f ?? {}) as Record<string, unknown>
    if (typeof content !== 'string' || content.length === 0 || content.length > MAX_FILE_CHARS) {
      throw new FintechError(400, `Each file needs content of up to ${MAX_FILE_CHARS} characters.`, 'invalid_input')
    }
    return { path: assertWritablePath(path), content }
  })
  if (new Set(files.map((f) => f.path)).size !== files.length) throw new FintechError(400, 'Duplicate file paths.', 'invalid_input')

  const problems = auditFiles(files)
  if (problems.length > 0) return { status: 'BLOCKED_BY_NUANCE_LAB' as const, problems }

  const { base } = config()
  const slug = String(input.featureSlug ?? 'change').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'change'
  const branch = `vex/${slug}-${Date.now().toString(36)}`

  const baseRef = await gh<{ object: { sha: string } }>(`/git/ref/heads/${encodePath(base)}`)
  await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseRef.object.sha }) })

  for (const file of files) {
    const existing = await gh<{ sha?: string }>(`/contents/${encodePath(file.path)}?ref=${encodeURIComponent(branch)}`).catch((error) => {
      if (error instanceof FintechError && error.status === 404) return null
      throw error
    })
    await gh(`/contents/${encodePath(file.path)}`, {
      method: 'PUT',
      body: JSON.stringify({
        message: `feat(vex): ${title} [${file.path}]`.slice(0, 200),
        content: Buffer.from(file.content, 'utf-8').toString('base64'),
        branch,
        ...(existing?.sha ? { sha: existing.sha } : {}),
      }),
    })
  }

  const pr = await gh<{ number: number; html_url: string }>('/pulls', {
    method: 'POST',
    body: JSON.stringify({
      title: `[Vex] ${title}`,
      head: branch,
      base,
      draft: true,
      body: `${summary}\n\n### Files\n${files.map((f) => `- \`${f.path}\``).join('\n')}\n\nRequested by ${input.requestedBy}. Passed the Nuance Lab static checks only; it still needs type-checking, tests and human review before merge.`,
    }),
  })

  return { status: 'PR_CREATED' as const, prNumber: pr.number, prUrl: pr.html_url, branch, files: files.map((f) => f.path) }
}
