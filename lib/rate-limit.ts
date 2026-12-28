import 'server-only'
import { isStoreConfigured, store } from '@/lib/db/doc-store'
import { HttpError } from '@/lib/session'

type FailureWindow = { failures: number; resetAt: number }

// Used only when the document store is not configured (local development).
const memory = new Map<string, FailureWindow>()

const docId = (key: string) => key.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120)
const ref = (key: string) => store().collection('rateLimits').doc(docId(key))

async function readWindow(key: string): Promise<FailureWindow | null> {
  if (!isStoreConfigured()) return memory.get(key) ?? null
  const data = (await ref(key).get()).data()
  if (!data) return null
  return { failures: Number(data.failures ?? 0), resetAt: Number(data.resetAt ?? 0) }
}

/** Throws 429 while `key` has used up its failed attempts for the current window. */
export async function assertNotLocked(key: string, maxFailures: number): Promise<void> {
  const current = await readWindow(key)
  if (current && current.resetAt > Date.now() && current.failures >= maxFailures) {
    throw new HttpError(429, 'Too many incorrect attempts. Try again in a few minutes.')
  }
}

/** Counts one failed attempt. The window starts at the first failure and does not slide. */
export async function recordFailure(key: string, windowMs: number): Promise<void> {
  const now = Date.now()
  if (!isStoreConfigured()) {
    const current = memory.get(key)
    const active = current && current.resetAt > now
    memory.set(key, { failures: active ? current.failures + 1 : 1, resetAt: active ? current.resetAt : now + windowMs })
    return
  }
  const target = ref(key)
  await store().runTransaction(async (tx) => {
    const data = (await tx.get(target)).data()
    const active = data && Number(data.resetAt) > now
    tx.set(target, {
      failures: active ? Number(data.failures ?? 0) + 1 : 1,
      resetAt: active ? Number(data.resetAt) : now + windowMs,
    })
  })
}

/** Counts one request against `key` and returns true once more than `max` requests landed in the window. */
export async function isRateLimited(key: string, max: number, windowMs: number): Promise<boolean> {
  const now = Date.now()
  if (!isStoreConfigured()) {
    const current = memory.get(key)
    const active = current && current.resetAt > now
    const failures = active ? current.failures + 1 : 1
    memory.set(key, { failures, resetAt: active ? current.resetAt : now + windowMs })
    return failures > max
  }
  const target = ref(key)
  return store().runTransaction(async (tx) => {
    const data = (await tx.get(target)).data()
    const active = data && Number(data.resetAt) > now
    const failures = active ? Number(data.failures ?? 0) + 1 : 1
    tx.set(target, { failures, resetAt: active ? Number(data.resetAt) : now + windowMs })
    return failures > max
  })
}

export async function clearFailures(key: string): Promise<void> {
  if (!isStoreConfigured()) {
    memory.delete(key)
    return
  }
  await ref(key).delete()
}
