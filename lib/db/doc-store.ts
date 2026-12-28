import 'server-only'
import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { pool } from '@/lib/db'
import { resolveConnectionString } from '@/lib/db/connection'

/**
 * Document store on Neon Postgres. Documents live in the `documents` table as JSONB, addressed by path
 * (`users/{id}`, `lounges/{id}/members/{uid}`). Equality, `in` and `array-contains` filters run in SQL through
 * JSONB containment; range filters, ordering and limits run in memory on the already-narrowed collection.
 * Writers take a per-document advisory lock, so read-modify-write updates (increments, merges) are atomic.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type DocumentData = Record<string, any>

export function isStoreConfigured(): boolean {
  return Boolean(resolveConnectionString())
}

export class StoreError extends Error {
  constructor(
    message: string,
    readonly code: 'not-found' | 'already-exists',
  ) {
    super(message)
    this.name = 'StoreError'
  }
}

// --- Values -----------------------------------------------------------------

/** A stored point in time. Dates are written as `{ __ts: ISO }` so they stay distinguishable from strings. */
export class Timestamp {
  constructor(private readonly ms: number) {}
  static now() {
    return new Timestamp(Date.now())
  }
  static fromDate(date: Date) {
    return new Timestamp(date.getTime())
  }
  toDate() {
    return new Date(this.ms)
  }
  toMillis() {
    return this.ms
  }
  toJSON() {
    return new Date(this.ms).toISOString()
  }
  valueOf() {
    return this.ms
  }
}

/**
 * Next.js bundles server actions, route handlers and pages as separate module graphs that share one Postgres
 * store, so a Timestamp created by one copy of this module must still be recognised by another. `instanceof`
 * fails across copies, and the value would be stored as the plain object `{ ms: ... }` instead of `{ __ts }`.
 */
function isTimestamp(value: unknown): value is Timestamp {
  if (value instanceof Timestamp) return true
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { ms?: unknown }).ms === 'number' &&
    typeof (value as { toDate?: unknown }).toDate === 'function' &&
    typeof (value as { toMillis?: unknown }).toMillis === 'function'
  )
}

type FieldOpKind = 'increment' | 'serverTimestamp' | 'delete' | 'arrayUnion' | 'arrayRemove'

// Next.js bundles server actions and pages as separate module graphs that share one globalThis store, so a
// FieldOp built by one copy of this module must still be recognised by the other. `instanceof` fails across
// copies and the op would be persisted as a plain `{ kind, value }` object, so ops carry a global brand instead.
const FIELD_OP_BRAND = Symbol.for('dreamgalaxy.doc-store.FieldOp')

class FieldOp {
  readonly [FIELD_OP_BRAND] = true

  constructor(
    readonly kind: FieldOpKind,
    readonly value?: unknown,
  ) {}
}

function isFieldOp(value: unknown): value is FieldOp {
  return typeof value === 'object' && value !== null && (value as Record<symbol, unknown>)[FIELD_OP_BRAND] === true
}

export const FieldValue = {
  increment: (n: number) => new FieldOp('increment', n),
  serverTimestamp: () => new FieldOp('serverTimestamp'),
  delete: () => new FieldOp('delete'),
  arrayUnion: (...values: unknown[]) => new FieldOp('arrayUnion', values),
  arrayRemove: (...values: unknown[]) => new FieldOp('arrayRemove', values),
}

const TS_KEY = '__ts'
const REMOVE = Symbol('remove')

function isPlain(value: unknown): value is DocumentData {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Date) &&
    !isTimestamp(value) &&
    !isFieldOp(value)
  )
}

function encode(value: unknown): unknown {
  if (value instanceof Date) return { [TS_KEY]: value.toISOString() }
  if (isTimestamp(value)) return { [TS_KEY]: value.toDate().toISOString() }
  if (Array.isArray(value)) return value.map(encode)
  if (isPlain(value)) {
    const out: DocumentData = {}
    for (const [key, inner] of Object.entries(value)) {
      if (inner !== undefined) out[key] = encode(inner)
    }
    return out
  }
  return value
}

function decode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(decode)
  if (value && typeof value === 'object') {
    const record = value as DocumentData
    const keys = Object.keys(record)
    if (keys.length === 1 && keys[0] === TS_KEY && typeof record[TS_KEY] === 'string') {
      return new Timestamp(Date.parse(record[TS_KEY]))
    }
    // Older rows written across module copies stored a Timestamp as its internal shape `{ ms }`; read it back.
    if (keys.length === 1 && keys[0] === 'ms' && typeof record.ms === 'number') {
      return new Timestamp(record.ms)
    }
    const out: DocumentData = {}
    for (const key of keys) out[key] = decode(record[key])
    return out
  }
  return value
}

/** Resolves field operations (increment, serverTimestamp, ...) against the value currently stored. */
function resolve(value: unknown, current: unknown): unknown {
  if (isFieldOp(value)) {
    switch (value.kind) {
      case 'increment':
        return (typeof current === 'number' ? current : 0) + (value.value as number)
      case 'serverTimestamp':
        return new Date()
      case 'delete':
        return REMOVE
      case 'arrayUnion': {
        const base = Array.isArray(current) ? [...current] : []
        for (const item of value.value as unknown[]) {
          if (!base.some((existing) => JSON.stringify(encode(existing)) === JSON.stringify(encode(item)))) base.push(item)
        }
        return base
      }
      case 'arrayRemove': {
        const base = Array.isArray(current) ? current : []
        const removed = (value.value as unknown[]).map((item) => JSON.stringify(encode(item)))
        return base.filter((existing) => !removed.includes(JSON.stringify(encode(existing))))
      }
    }
  }
  if (isPlain(value)) {
    const out: DocumentData = {}
    for (const [key, inner] of Object.entries(value)) {
      if (UNSAFE_KEYS.has(key)) continue
      const next = resolve(inner, isPlain(current) ? current[key] : undefined)
      if (next !== REMOVE && next !== undefined) out[key] = next
    }
    return out
  }
  if (Array.isArray(value)) return value.map((item) => resolve(item, undefined))
  return value
}

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function deepMerge(base: DocumentData, patch: DocumentData): DocumentData {
  const out = { ...base }
  for (const [key, value] of Object.entries(patch)) {
    if (UNSAFE_KEYS.has(key)) continue
    out[key] = isPlain(value) && isPlain(out[key]) ? deepMerge(out[key], value) : value
  }
  return out
}

function setPath(target: DocumentData, path: string[], value: unknown) {
  if (path.some((part) => UNSAFE_KEYS.has(part))) return
  let cursor = target
  for (const part of path.slice(0, -1)) {
    if (!isPlain(cursor[part])) cursor[part] = {}
    cursor = cursor[part]
  }
  const leaf = path[path.length - 1]
  if (value === REMOVE) delete cursor[leaf]
  else cursor[leaf] = value
}

function getPath(source: DocumentData, path: string[]): unknown {
  let cursor: unknown = source
  for (const part of path) {
    if (UNSAFE_KEYS.has(part) || !isPlain(cursor)) return undefined
    cursor = cursor[part]
  }
  return cursor
}

// --- Snapshots ----------------------------------------------------------------

export class DocumentSnapshot {
  constructor(
    readonly ref: DocumentReference,
    private readonly stored: DocumentData | undefined,
  ) {}
  get id() {
    return this.ref.id
  }
  get exists() {
    return this.stored !== undefined
  }
  data(): DocumentData {
    return this.stored as DocumentData
  }
}

export type QueryDocumentSnapshot = DocumentSnapshot

export class QuerySnapshot {
  constructor(readonly docs: DocumentSnapshot[]) {}
  get size() {
    return this.docs.length
  }
  get empty() {
    return this.docs.length === 0
  }
  forEach(callback: (doc: DocumentSnapshot) => void) {
    this.docs.forEach(callback)
  }
}

// --- Writes -------------------------------------------------------------------

type Queryable = Pick<PoolClient, 'query'>

type WriteOp =
  | { kind: 'set'; ref: DocumentReference; data: DocumentData; merge?: boolean }
  | { kind: 'update'; ref: DocumentReference; data: DocumentData }
  | { kind: 'create'; ref: DocumentReference; data: DocumentData }
  | { kind: 'delete'; ref: DocumentReference }

async function lock(q: Queryable, key: string) {
  await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key])
}

async function readStored(q: Queryable, path: string): Promise<DocumentData | undefined> {
  const result = await q.query('SELECT data FROM documents WHERE path = $1', [path])
  return result.rowCount ? (decode(result.rows[0].data) as DocumentData) : undefined
}

async function writeStored(q: Queryable, ref: DocumentReference, data: DocumentData) {
  await q.query(
    `INSERT INTO documents (path, collection, id, data) VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (path) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`,
    [ref.path, ref.parentPath, ref.id, JSON.stringify(encode(data))],
  )
}

async function applyOp(q: Queryable, op: WriteOp) {
  const { ref } = op
  await lock(q, ref.path)
  if (op.kind === 'delete') {
    await q.query('DELETE FROM documents WHERE path = $1', [ref.path])
    return
  }
  const existing = await readStored(q, ref.path)
  if (op.kind === 'create') {
    if (existing) throw new StoreError(`Document ${ref.path} already exists`, 'already-exists')
    await writeStored(q, ref, resolve(op.data, undefined) as DocumentData)
    return
  }
  if (op.kind === 'set') {
    const next = op.merge
      ? deepMerge(existing ?? {}, resolve(op.data, existing) as DocumentData)
      : (resolve(op.data, undefined) as DocumentData)
    await writeStored(q, ref, next)
    return
  }
  if (!existing) throw new StoreError(`Document ${ref.path} not found`, 'not-found')
  const next = structuredClone(existing)
  for (const [key, value] of Object.entries(op.data)) {
    const path = key.split('.')
    setPath(next, path, resolve(value, getPath(existing, path)))
  }
  await writeStored(q, ref, next)
}

const RETRYABLE = new Set(['40001', '40P01'])

async function inTransaction<T>(fn: (client: PoolClient) => Promise<T>, attempts = 5): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined)
      const code = (error as { code?: string }).code
      if (code && RETRYABLE.has(code) && attempt < attempts) continue
      throw error
    } finally {
      client.release()
    }
  }
}

async function runOps(ops: WriteOp[]) {
  if (ops.length === 0) return
  await inTransaction(async (client) => {
    for (const op of ops) await applyOp(client, op)
  })
}

// --- Queries ------------------------------------------------------------------

type WhereOp = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in' | 'not-in' | 'array-contains' | 'array-contains-any'
type Filter = { field: string; op: WhereOp; value: unknown }
type Order = { field: string; direction: 'asc' | 'desc' }

function nest(field: string, value: unknown): DocumentData {
  const parts = field.split('.')
  return parts.reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as DocumentData
}

function comparable(value: unknown): unknown {
  if (value instanceof Date) return value.getTime()
  if (value instanceof Timestamp) return value.toMillis()
  return value
}

function compare(a: unknown, b: unknown): number {
  const left = comparable(a)
  const right = comparable(b)
  if (left === right) return 0
  if (left === undefined || left === null) return -1
  if (right === undefined || right === null) return 1
  if (typeof left === 'number' && typeof right === 'number') return left - right
  return String(left) < String(right) ? -1 : 1
}

function matchesFilter(data: DocumentData, filter: Filter): boolean {
  const actual = comparable(getPath(data, filter.field.split('.')))
  const expected = comparable(filter.value)
  switch (filter.op) {
    case '==':
      return compare(actual, expected) === 0
    case '!=':
      return actual !== undefined && compare(actual, expected) !== 0
    case '<':
      return actual !== undefined && actual !== null && compare(actual, expected) < 0
    case '<=':
      return actual !== undefined && actual !== null && compare(actual, expected) <= 0
    case '>':
      return actual !== undefined && actual !== null && compare(actual, expected) > 0
    case '>=':
      return actual !== undefined && actual !== null && compare(actual, expected) >= 0
    case 'in':
      return (expected as unknown[]).some((candidate) => compare(actual, candidate) === 0)
    case 'not-in':
      return actual !== undefined && !(expected as unknown[]).some((candidate) => compare(actual, candidate) === 0)
    case 'array-contains':
      return Array.isArray(actual) && actual.some((item) => compare(item, expected) === 0)
    case 'array-contains-any':
      return Array.isArray(actual) && actual.some((item) => (expected as unknown[]).some((c) => compare(item, c) === 0))
  }
}

const SQL_OPS = new Set<WhereOp>(['==', 'in', 'array-contains'])

export class Query {
  constructor(
    readonly collectionPath: string,
    protected readonly filters: Filter[] = [],
    protected readonly orders: Order[] = [],
    protected readonly max: number | null = null,
    protected readonly fields: string[] | null = null,
  ) {}

  where(field: string, op: WhereOp, value: unknown): Query {
    return new Query(this.collectionPath, [...this.filters, { field, op, value }], this.orders, this.max, this.fields)
  }

  orderBy(field: string, direction: 'asc' | 'desc' = 'asc'): Query {
    return new Query(this.collectionPath, this.filters, [...this.orders, { field, direction }], this.max, this.fields)
  }

  limit(count: number): Query {
    return new Query(this.collectionPath, this.filters, this.orders, count, this.fields)
  }

  select(...fields: string[]): Query {
    return new Query(this.collectionPath, this.filters, this.orders, this.max, fields)
  }

  async get(): Promise<QuerySnapshot> {
    return this.execute(pool)
  }

  count() {
    return {
      get: async () => {
        const snapshot = await this.get()
        return { data: () => ({ count: snapshot.size }) }
      },
    }
  }

  onSnapshot(onNext: (snapshot: QuerySnapshot) => void, onError?: (error: Error) => void): () => void {
    return poll(
      async () => {
        const snapshot = await this.get()
        return { snapshot, key: JSON.stringify(snapshot.docs.map((d) => [d.id, encode(d.data())])) }
      },
      onNext,
      onError,
    )
  }

  /** Runs the query on `q`; `locked` makes a transaction serialize with others reading this collection. */
  async execute(q: Queryable, locked = false): Promise<QuerySnapshot> {
    if (locked) await lock(q, `collection:${this.collectionPath}`)
    const params: unknown[] = [this.collectionPath]
    const where = ['collection = $1']
    for (const filter of this.filters.filter((f) => SQL_OPS.has(f.op))) {
      if (filter.op === 'in') {
        const options = (filter.value as unknown[]).map((candidate) => {
          params.push(JSON.stringify(encode(nest(filter.field, candidate))))
          return `data @> $${params.length}::jsonb`
        })
        where.push(options.length ? `(${options.join(' OR ')})` : 'false')
      } else {
        const value = filter.op === 'array-contains' ? [filter.value] : filter.value
        params.push(JSON.stringify(encode(nest(filter.field, value))))
        where.push(`data @> $${params.length}::jsonb`)
      }
    }
    const memoryFilters = this.filters.filter((f) => !SQL_OPS.has(f.op))
    let sql = `SELECT path, id, data FROM documents WHERE ${where.join(' AND ')}`
    if (this.max !== null && this.orders.length === 0 && memoryFilters.length === 0) sql += ` LIMIT ${Math.max(0, Math.floor(this.max))}`

    const result = await q.query(sql, params)
    let rows = result.rows.map((row) => ({ id: row.id as string, path: row.path as string, data: decode(row.data) as DocumentData }))
    for (const filter of memoryFilters) rows = rows.filter((row) => matchesFilter(row.data, filter))
    if (this.orders.length) {
      for (const order of this.orders) rows = rows.filter((row) => getPath(row.data, order.field.split('.')) !== undefined)
      rows.sort((a, b) => {
        for (const order of this.orders) {
          const parts = order.field.split('.')
          const result = compare(getPath(a.data, parts), getPath(b.data, parts))
          if (result !== 0) return order.direction === 'desc' ? -result : result
        }
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
      })
    }
    if (this.max !== null) rows = rows.slice(0, this.max)
    const fields = this.fields
    return new QuerySnapshot(
      rows.map((row) => {
        const data = fields ? Object.fromEntries(fields.filter((f) => row.data[f] !== undefined).map((f) => [f, row.data[f]])) : row.data
        return new DocumentSnapshot(new DocumentReference(row.path), data)
      }),
    )
  }
}

// --- References ---------------------------------------------------------------

export class DocumentReference {
  readonly id: string
  readonly parentPath: string

  constructor(readonly path: string) {
    const index = path.lastIndexOf('/')
    this.id = path.slice(index + 1)
    this.parentPath = path.slice(0, index)
  }

  get parent() {
    return new CollectionReference(this.parentPath)
  }

  collection(name: string) {
    return new CollectionReference(`${this.path}/${name}`)
  }

  async get(): Promise<DocumentSnapshot> {
    return new DocumentSnapshot(this, await readStored(pool, this.path))
  }

  async set(data: DocumentData, options?: { merge?: boolean }) {
    await runOps([{ kind: 'set', ref: this, data, merge: options?.merge }])
  }

  async update(data: DocumentData) {
    await runOps([{ kind: 'update', ref: this, data }])
  }

  async create(data: DocumentData) {
    await runOps([{ kind: 'create', ref: this, data }])
  }

  async delete() {
    await runOps([{ kind: 'delete', ref: this }])
  }

  onSnapshot(onNext: (snapshot: DocumentSnapshot) => void, onError?: (error: Error) => void): () => void {
    return poll(
      async () => {
        const snapshot = await this.get()
        return { snapshot, key: JSON.stringify(snapshot.exists ? encode(snapshot.data()) : null) }
      },
      onNext,
      onError,
    )
  }
}

export class CollectionReference extends Query {
  constructor(path: string) {
    super(path)
  }

  get id() {
    return this.collectionPath.slice(this.collectionPath.lastIndexOf('/') + 1)
  }

  doc(id: string = randomUUID().replace(/-/g, '')) {
    return new DocumentReference(`${this.collectionPath}/${id}`)
  }

  async add(data: DocumentData) {
    const ref = this.doc()
    await ref.create(data)
    return ref
  }
}

// --- Transactions & batches ---------------------------------------------------

export class Transaction {
  readonly ops: WriteOp[] = []

  constructor(private readonly client: PoolClient) {}

  async get(target: DocumentReference): Promise<DocumentSnapshot>
  async get(target: Query): Promise<QuerySnapshot>
  async get(target: DocumentReference | Query): Promise<DocumentSnapshot | QuerySnapshot> {
    if (target instanceof DocumentReference) {
      await lock(this.client, target.path)
      return new DocumentSnapshot(target, await readStored(this.client, target.path))
    }
    return target.execute(this.client, true)
  }

  async getAll(...refs: DocumentReference[]) {
    return Promise.all(refs.map((ref) => this.get(ref)))
  }

  set(ref: DocumentReference, data: DocumentData, options?: { merge?: boolean }) {
    this.ops.push({ kind: 'set', ref, data, merge: options?.merge })
    return this
  }
  update(ref: DocumentReference, data: DocumentData) {
    this.ops.push({ kind: 'update', ref, data })
    return this
  }
  create(ref: DocumentReference, data: DocumentData) {
    this.ops.push({ kind: 'create', ref, data })
    return this
  }
  delete(ref: DocumentReference) {
    this.ops.push({ kind: 'delete', ref })
    return this
  }
}

export class WriteBatch {
  private readonly ops: WriteOp[] = []

  set(ref: DocumentReference, data: DocumentData, options?: { merge?: boolean }) {
    this.ops.push({ kind: 'set', ref, data, merge: options?.merge })
    return this
  }
  update(ref: DocumentReference, data: DocumentData) {
    this.ops.push({ kind: 'update', ref, data })
    return this
  }
  create(ref: DocumentReference, data: DocumentData) {
    this.ops.push({ kind: 'create', ref, data })
    return this
  }
  delete(ref: DocumentReference) {
    this.ops.push({ kind: 'delete', ref })
    return this
  }
  async commit() {
    await runOps(this.ops)
  }
}

// --- Live listeners -------------------------------------------------------------

const POLL_MS = 1500

/** Postgres has no push channel through the pooled serverless connection, so listeners poll and emit on change. */
function poll<T>(
  read: () => Promise<{ snapshot: T; key: string }>,
  onNext: (snapshot: T) => void,
  onError?: (error: Error) => void,
): () => void {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let last: string | undefined

  const tick = async () => {
    if (stopped) return
    try {
      const { snapshot, key } = await read()
      if (!stopped && key !== last) {
        last = key
        onNext(snapshot)
      }
    } catch (error) {
      onError?.(error as Error)
    } finally {
      if (!stopped) timer = setTimeout(tick, POLL_MS)
    }
  }
  void tick()

  return () => {
    stopped = true
    if (timer) clearTimeout(timer)
  }
}

// --- Entry point ----------------------------------------------------------------

export class Store {
  collection(path: string) {
    return new CollectionReference(path)
  }

  batch() {
    return new WriteBatch()
  }

  async getAll(...refs: DocumentReference[]): Promise<DocumentSnapshot[]> {
    if (refs.length === 0) return []
    const result = await pool.query('SELECT path, data FROM documents WHERE path = ANY($1::text[])', [refs.map((r) => r.path)])
    const byPath = new Map(result.rows.map((row) => [row.path as string, decode(row.data) as DocumentData]))
    return refs.map((ref) => new DocumentSnapshot(ref, byPath.get(ref.path)))
  }

  /** Deletes a document with everything below it, or every document in a collection and its subcollections. */
  async recursiveDelete(target: DocumentReference | CollectionReference): Promise<void> {
    const path = target instanceof DocumentReference ? target.path : target.collectionPath
    const prefix = `${path.replace(/[\\%_]/g, '\\$&')}/%`
    await pool.query('DELETE FROM documents WHERE path = $1 OR path LIKE $2', [path, prefix])
  }

  async runTransaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T> {
    return inTransaction(async (client) => {
      const tx = new Transaction(client)
      const result = await fn(tx)
      for (const op of tx.ops) await applyOp(client, op)
      return result
    })
  }
}

const globalForStore = globalThis as unknown as { documentStore?: Store }

/** Server-only handle to the Neon document store. */
export function store(): Store {
  if (!isStoreConfigured()) throw new Error('Database is not configured')
  return (globalForStore.documentStore ??= new Store())
}
