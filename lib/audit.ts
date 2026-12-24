import 'server-only'
import { store, isStoreConfigured } from '@/lib/db/doc-store'

export type AuditEntry = {
  id: string
  actorId: string
  actorName?: string
  action: string
  targetId?: string | null
  targetType?: string | null
  detail?: string | null
  createdAt: string
}

export async function logAudit(entry: { actorId: string; actorName?: string; action: string; targetId?: string | null; targetType?: string | null; detail?: string | null }): Promise<void> {
  if (!isStoreConfigured()) return
  try {
    await store().collection('auditLog').add({ ...entry, createdAt: new Date() })
  } catch (error) {
    console.error('[audit] write failed', error)
  }
}

export async function listAudit(limit = 50): Promise<AuditEntry[]> {
  if (!isStoreConfigured()) return []
  try {
    const snap = await store().collection('auditLog').orderBy('createdAt', 'desc').limit(limit).get()
    return snap.docs.map((doc) => {
      const d = doc.data()
      return {
        id: doc.id,
        actorId: String(d.actorId ?? ''),
        actorName: typeof d.actorName === 'string' ? d.actorName : undefined,
        action: String(d.action ?? ''),
        targetId: d.targetId ?? null,
        targetType: d.targetType ?? null,
        detail: d.detail ?? null,
        createdAt: d.createdAt?.toDate?.().toISOString?.() ?? String(d.createdAt ?? ''),
      }
    })
  } catch (error) {
    console.error('[audit] list failed', error)
    return []
  }
}
