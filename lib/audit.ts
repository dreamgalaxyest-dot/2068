import 'server-only'
import { store, isStoreConfigured } from '@/lib/db/doc-store'
import { HttpError, type SessionUser } from '@/lib/session'

/** Append-only record of staff actions (`auditLog/{id}`). Never blocks the action it describes. */
export async function logAudit(actor: SessionUser, action: string, detail: Record<string, unknown> = {}): Promise<void> {
  if (!isStoreConfigured()) return
  try {
    await store().collection('auditLog').add({
      actorId: actor.id,
      actorEmail: actor.email,
      action,
      detail,
      at: new Date(),
    })
  } catch (error) {
    console.error('[audit] write failed', error)
  }
}

export type AuditEntry = {
  id: string
  actorEmail: string
  action: string
  detail: string
  note: string
  at: string
  editedBy: string | null
  editedAt: string | null
  /** Snapshot of the entry before its first edit, so changes stay traceable. */
  original: { action: string; detail: string } | null
}

export async function listAudit(limit = 30): Promise<AuditEntry[]> {
  if (!isStoreConfigured()) return []
  const snap = await store().collection('auditLog').orderBy('at', 'desc').limit(limit).get()
  return snap.docs.map((doc) => {
    const d = doc.data()
    return {
      id: doc.id,
      actorEmail: String(d.actorEmail ?? ''),
      action: String(d.action ?? ''),
      detail: JSON.stringify(d.detail ?? {}, null, 2),
      note: String(d.note ?? ''),
      at: d.at?.toDate?.().toISOString() ?? '',
      editedBy: d.editedBy ? String(d.editedBy) : null,
      editedAt: d.editedAt?.toDate?.().toISOString() ?? null,
      original: d.original ? { action: String(d.original.action ?? ''), detail: JSON.stringify(d.original.detail ?? {}, null, 2) } : null,
    }
  })
}

/**
 * Super-admin annotation of an existing log record. The log stays append-only: the action, details and actor
 * are never changed, entries that record edits cannot be annotated, and the caller records the previous note.
 */
export async function updateAudit(actor: SessionUser, id: string, input: { note: string }): Promise<{ previousNote: string }> {
  if (!isStoreConfigured()) throw new HttpError(503, 'The audit log is not available.')
  const note = input.note.trim().slice(0, 1000)
  const ref = store().collection('auditLog').doc(id)
  return store().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) throw new HttpError(404, 'Log entry not found.')
    const current = snap.data() ?? {}
    if (String(current.action ?? '').startsWith('audit.')) throw new HttpError(403, 'Records of log edits cannot be changed.')
    tx.update(ref, { note, editedBy: actor.email, editedAt: new Date() })
    return { previousNote: String(current.note ?? '') }
  })
}
