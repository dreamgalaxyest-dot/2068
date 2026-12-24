import 'server-only'
import { Pool } from 'pg'
import { resolveConnectionString } from '@/lib/db/connection'

/**
 * Firestore-style document store persisted in the Neon `documents` table (see 006-documents.sql).
 * When no Postgres connection string is configured the store keeps documents in process memory so
 * pages and routes still render (empty/transient state) instead of crashing.
 */

export type DocumentData = Record<string, any>

type FieldOp = { __fieldOp: 'increment' | 'timestamp' | 'delete' | 'arrayUnion' | 'arrayRemove'; value?: any }

export const FieldValue = {
  increment: (value: number): any => ({ __fieldOp: 'increment', value }),
  serverTimestamp: (): any => ({ __fieldOp: 'timestamp' }),
  delete: (): any => ({ __fieldOp: 'delete' }),
  arrayUnion: (...items: any[]): any => ({ __fieldOp: 'arrayUnion', value: items }),
  arrayRemove: (...items: any[]): any => ({ __fieldOp: 'arrayRemove', value: items }),
}

const isFieldOp = (value: unknown): value is FieldOp =>
  typeof value === 'object' && value !== null && typeof (value as FieldOp).__fieldOp === 'string'

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/

function revive(value: any): any {
  if (typeof value === 'string') {
    if (ISO_DATE.test(value)) {
      const date = new Date(value)
      if (!Number.isNaN(date.getTime())) return date
    }
    return value
  }
  if (Array.isArray(value)) return value.map(revive)
  if (value && typeof value === 'object') {
    const out: Record<string, any> = {}
    for (const [k, v] of Object.entries(value)) out[k] = revive(v)
    return out
  }
  return value
}

function applyOps(existing: DocumentData, patch: DocumentData, merge: boolean): DocumentData {
  const base: DocumentData = merge ? { ...existing } : {}
  for (const [key, raw] of Object.entries(patch)) {
    if (isFieldOp(raw)) {
      const current = base[key]
      switch (raw.__fieldOp) {
        case 'increment':
          base[key] = (typeof current === 'number' ? current : 0) + Number(raw.value ?? 0)
          break
        case 'timestamp':
          base[key] = new Date()
          break
        case 'delete':
          delete base[key]
          break
        case 'arrayUnion': {
          const arr = Array.isArray(current) ? [...current] : []
          for (const item of raw.value ?? []) if (!arr.includes(item)) arr.push(item)
          base[key] = arr
          break
        }
        case 'arrayRemove': {
          const arr = Array.isArray(current) ? [...current] : []
          base[key] = arr.filter((item) => !(raw.value ?? []).includes(item))
          break
        }
      }
    } else {
      base[key] = raw
    }
  }
  return base
}

const globalForDocStore = globalThis as unknown as {
  docMemory?: Map<string, DocumentData>
  docPool?: Pool
}
const memory = (globalForDocStore.docMemory ??= new Map<string, DocumentData>())

function getPool(): Pool | null {
  const connectionString = resolveConnectionString()
  if (!connectionString) return null
  globalForDocStore.docPool ??= new Pool({ connectionString, max: 5 })
  return globalForDocStore.docPool
}

export function isStoreConfigured(): boolean {
  return Boolean(resolveConnectionString())
}

function splitPath(fullPath: string): { collection: string; id: string } {
  const segments = fullPath.split('/').filter(Boolean)
  const id = segments[segments.length - 1]
  return { collection: segments.slice(0, -1).join('/'), id }
}

async function readAll(collection: string): Promise<Map<string, DocumentData>> {
  const pool = getPool()
  const out = new Map<string, DocumentData>()
  if (!pool) {
    for (const [path, data] of memory) {
      if (splitPath(path).collection === collection) out.set(path, revive(data))
    }
    return out
  }
  const result = await pool.query('SELECT path, data FROM documents WHERE collection = $1', [collection])
  for (const row of result.rows) out.set(row.path, revive(row.data ?? {}))
  return out
}

async function readDoc(path: string): Promise<DocumentData | null> {
  const pool = getPool()
  if (!pool) {
    const data = memory.get(path)
    return data ? revive(data) : null
  }
  const result = await pool.query('SELECT data FROM documents WHERE path = $1', [path])
  if (!result.rows.length) return null
  return revive(result.rows[0].data ?? {})
}

async function writeDoc(path: string, data: DocumentData) {
  const pool = getPool()
  if (!pool) {
    memory.set(path, JSON.parse(JSON.stringify(data)))
    return
  }
  const { collection, id } = splitPath(path)
  await pool.query(
    `INSERT INTO documents (path, collection, id, data, updated_at)
     VALUES ($1, $2, $3, $4::jsonb, now())
     ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [path, collection, id, JSON.stringify(data)],
  )
}

async function removeDoc(path: string) {
  const pool = getPool()
  if (!pool) {
    memory.delete(path)
    return
  }
  await pool.query('DELETE FROM documents WHERE path = $1', [path])
}

type WhereOp = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in' | 'not-in' | 'array-contains' | 'array-contains-any'

type Filter = { field: string; op: WhereOp; value: any }

const asComparable = (value: any): any => {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'string' && ISO_DATE.test(value)) return new Date(value).getTime()
  return value
}

function matchesFilter(data: DocumentData, filter: Filter): boolean {
  const actual = data[filter.field]
  switch (filter.op) {
    case '==':
      return asComparable(actual) === asComparable(filter.value)
    case '!=':
      return asComparable(actual) !== asComparable(filter.value)
    case '<':
      return asComparable(actual) < asComparable(filter.value)
    case '<=':
      return asComparable(actual) <= asComparable(filter.value)
    case '>':
      return asComparable(actual) > asComparable(filter.value)
    case '>=':
      return asComparable(actual) >= asComparable(filter.value)
    case 'in':
      return Array.isArray(filter.value) && filter.value.some((v: any) => asComparable(v) === asComparable(actual))
    case 'not-in':
      return !Array.isArray(filter.value) || !filter.value.some((v: any) => asComparable(v) === asComparable(actual))
    case 'array-contains':
      return Array.isArray(actual) && actual.includes(filter.value)
    case 'array-contains-any':
      return Array.isArray(actual) && Array.isArray(filter.value) && filter.value.some((v: any) => actual.includes(v))
    default:
      return true
  }
}

export type DocumentSnapshot<T = DocumentData> = {
  id: string
  ref: DocumentReference<T>
  exists: boolean
  data: () => T | undefined
}

export type QueryDocumentSnapshot<T = DocumentData> = {
  id: string
  ref: DocumentReference<T>
  data: () => T
}

export type QuerySnapshot<T = DocumentData> = {
  docs: QueryDocumentSnapshot<T>[]
  size: number
  empty: boolean
  forEach: (callback: (doc: QueryDocumentSnapshot<T>) => void) => void
}

export type DocumentReference<T = DocumentData> = {
  id: string
  path: string
  collection: (name: string) => CollectionReference<any>
  get: () => Promise<DocumentSnapshot<T>>
  set: (data: Partial<T> & DocumentData, options?: { merge?: boolean }) => Promise<void>
  update: (data: Partial<T> & DocumentData) => Promise<void>
  delete: () => Promise<void>
}

export type Query<T = DocumentData> = {
  where: (field: string, op: WhereOp, value: any) => Query<T>
  orderBy: (field: string, direction?: 'asc' | 'desc') => Query<T>
  limit: (count: number) => Query<T>
  offset: (count: number) => Query<T>
  select: (...fields: string[]) => Query<T>
  count: () => { get: () => Promise<{ data: () => { count: number } }> }
  get: () => Promise<QuerySnapshot<T>>
}

export type CollectionReference<T = DocumentData> = Query<T> & {
  id: string
  path: string
  doc: (id?: string) => DocumentReference<T>
  add: (data: DocumentData) => Promise<DocumentReference<T>>
}

export type Transaction = {
  get: (ref: DocumentReference<any> | Query<any>) => Promise<any>
  getAll: (...refs: DocumentReference<any>[]) => Promise<DocumentSnapshot<any>[]>
  set: (ref: DocumentReference<any>, data: DocumentData, options?: { merge?: boolean }) => Promise<void>
  create: (ref: DocumentReference<any>, data: DocumentData) => Promise<void>
  update: (ref: DocumentReference<any>, data: DocumentData) => Promise<void>
  delete: (ref: DocumentReference<any>) => Promise<void>
}

type Batch = {
  set: (ref: DocumentReference<any>, data: DocumentData, options?: { merge?: boolean }) => void
  create: (ref: DocumentReference<any>, data: DocumentData) => void
  update: (ref: DocumentReference<any>, data: DocumentData) => void
  delete: (ref: DocumentReference<any>) => void
  commit: () => Promise<void>
}

function makeRef<T>(path: string): DocumentReference<T> {
  const { id } = splitPath(path)
  return {
    id,
    path,
    collection: (name: string) => makeCollection(`${path}/${name}`),
    get: async () => {
      const data = await readDoc(path)
      return {
        id,
        ref: makeRef<T>(path),
        exists: data !== null,
        data: () => (data === null ? undefined : (data as T)),
      }
    },
    set: async (data, options) => {
      const existing = options?.merge ? (await readDoc(path)) ?? {} : {}
      const next = applyOps(existing, data, Boolean(options?.merge))
      next.id = id
      await writeDoc(path, next)
    },
    update: async (data) => {
      const existing = await readDoc(path)
      if (existing === null) throw new Error(`Document ${path} not found`)
      const next = applyOps(existing, data, true)
      await writeDoc(path, next)
    },
    delete: async () => {
      await removeDoc(path)
    },
  }
}

function makeQuery<T>(collection: string, filters: Filter[], orders: [string, 'asc' | 'desc'][], max: number | null, skip: number, fields: string[] | null): Query<T> {
  const query: Query<T> = {
    where: (field, op, value) => makeQuery(collection, [...filters, { field, op, value }], orders, max, skip, fields),
    orderBy: (field, direction = 'asc') => makeQuery(collection, filters, [...orders, [field, direction]], max, skip, fields),
    limit: (count) => makeQuery(collection, filters, orders, count, skip, fields),
    offset: (count) => makeQuery(collection, filters, orders, max, count, fields),
    select: (...selected) => makeQuery(collection, filters, orders, max, skip, selected),
    count: () => ({
      get: async () => {
        const docs = await runQuery()
        return { data: () => ({ count: docs.length }) }
      },
    }),
    get: async () => {
      const docs = await runQuery()
      return {
        docs,
        size: docs.length,
        empty: docs.length === 0,
        forEach: (callback) => docs.forEach(callback),
      }
    },
  }

  async function runQuery(): Promise<QueryDocumentSnapshot<T>[]> {
    const all = await readAll(collection)
    let entries = [...all.entries()].filter(([, data]) => filters.every((f) => matchesFilter(data, f)))
    if (orders.length) {
      entries = entries.sort(([, a], [, b]) => {
        for (const [field, direction] of orders) {
          const av = asComparable(a[field])
          const bv = asComparable(b[field])
          if (av === bv) continue
          if (av === undefined || av === null) return direction === 'asc' ? -1 : 1
          if (bv === undefined || bv === null) return direction === 'asc' ? 1 : -1
          const cmp = av < bv ? -1 : 1
          return direction === 'asc' ? cmp : -cmp
        }
        return 0
      })
    }
    if (skip) entries = entries.slice(skip)
    if (max !== null) entries = entries.slice(0, max)
    return entries.map(([path, data]) => {
      const { id } = splitPath(path)
      let projected = data
      if (fields && fields.length) {
        projected = {}
        for (const field of fields) if (field in data) projected[field] = data[field]
      }
      return { id, ref: makeRef<T>(path), data: () => projected as T }
    })
  }

  return query
}

function makeCollection<T>(collection: string): CollectionReference<T> {
  const base = makeQuery<T>(collection, [], [], null, 0, null)
  return {
    ...base,
    id: collection.split('/').pop() ?? collection,
    path: collection,
    doc: (id?: string) => makeRef<T>(`${collection}/${id ?? Math.random().toString(36).slice(2, 14)}`),
    add: async (data) => {
      const id = Math.random().toString(36).slice(2, 14)
      const ref = makeRef<T>(`${collection}/${id}`)
      await ref.set(data)
      return ref
    },
  }
}

export type Firestore = {
  collection: <T = DocumentData>(name: string) => CollectionReference<T>
  doc: <T = DocumentData>(path: string) => DocumentReference<T>
  batch: () => Batch
  runTransaction: <R>(fn: (tx: Transaction) => Promise<R>) => Promise<R>
}

const transactionFor = (): Transaction => ({
  get: async (target) => {
    if ('where' in target && typeof (target as Query<any>).where === 'function') return (target as Query<any>).get()
    return (target as DocumentReference<any>).get()
  },
  getAll: async (...refs) => Promise.all(refs.map((ref) => ref.get())),
  set: async (ref, data, options) => ref.set(data, options),
  create: async (ref, data) => {
    const snap = await ref.get()
    if (snap.exists) throw new Error(`Document ${ref.path} already exists`)
    await ref.set(data)
  },
  update: async (ref, data) => ref.update(data),
  delete: async (ref) => ref.delete(),
})

export function store(): Firestore {
  return {
    collection: (name) => makeCollection(name),
    doc: (path) => makeRef(path),
    batch: () => {
      const ops: (() => Promise<void>)[] = []
      return {
        set: (ref, data, options) => ops.push(() => ref.set(data, options)),
        create: (ref, data) => ops.push(async () => {
          const snap = await ref.get()
          if (snap.exists) throw new Error(`Document ${ref.path} already exists`)
          await ref.set(data)
        }),
        update: (ref, data) => ops.push(() => ref.update(data)),
        delete: (ref) => ops.push(() => ref.delete()),
        commit: async () => {
          for (const op of ops) await op()
          ops.length = 0
        },
      }
    },
    runTransaction: async (fn) => fn(transactionFor()),
  }
}
