import { describe, it, expect, vi, beforeEach } from 'vitest'

// ---------------------------------------------------------------------------
// In-memory store that replaces the real database
// ---------------------------------------------------------------------------

interface StoredDrop {
  id: string
  encrypted_blob: string
  iv: string
  salt: string | null
  created_at: Date
  expires_at: Date
  max_views: number | null
  current_views: number
  burn_after_read: boolean
  password_hash: string | null
  content_type: string
  file_name: string | null
  size: number
  total_chunks: number
}

interface StoredChunk {
  id: string
  drop_id: string
  chunk_index: number
  encrypted_blob: string
  iv: string
}

let dropsStore: StoredDrop[] = []
let chunksStore: StoredChunk[] = []

// ---------------------------------------------------------------------------
// Mock: @deadrop/crypto/node
// ---------------------------------------------------------------------------
vi.mock('@deadrop/crypto/node', () => ({
  verifyPassword: (plain: string, hash: string) => plain === hash,
}))

// ---------------------------------------------------------------------------
// Mock: ../db/index.js  (the drizzle db object)
// ---------------------------------------------------------------------------
// We build a mock `db` that mimics the drizzle API surface used by the routes.
vi.mock('../src/db/index.js', () => {
  // Helpers to create fluent / chainable APIs that drizzle exposes
  const makeWhere = (cb: (predicate: any) => any) => ({ where: cb })

  const db: any = {
    // db.insert(table).values(data)
    insert: (table: any) => ({
      values: (data: any) => {
        if (table._name === 'drops') {
          dropsStore.push({
            created_at: new Date(),
            current_views: 0,
            burn_after_read: false,
            content_type: 'text',
            file_name: null,
            max_views: null,
            password_hash: null,
            salt: null,
            size: 0,
            total_chunks: 0,
            ...data,
          } as StoredDrop)
        } else {
          chunksStore.push(data as StoredChunk)
        }
        return Promise.resolve()
      },
    }),

    // db.delete(table).where(...)
    delete: (table: any) =>
      makeWhere((predicate: any) => {
        if (table._name === 'drops') {
          dropsStore = dropsStore.filter((d) => d.id !== predicate.__id)
          // cascade: also delete associated chunks
          chunksStore = chunksStore.filter((c) => c.drop_id !== predicate.__id)
        } else {
          chunksStore = chunksStore.filter((c) => c.id !== predicate.__id)
        }
        return Promise.resolve()
      }),

    // db.update(table).set(values).where(...)
    // NOTE: We must NOT mutate the original object that was already fetched via
    // findFirst, because real drizzle updates the DB row, not the JS reference.
    // Instead we replace the entry in the store with a new object.
    update: (table: any) => ({
      set: (values: any) =>
        makeWhere((predicate: any) => {
          if (table._name === 'drops') {
            const idx = dropsStore.findIndex((d) => d.id === predicate.__id)
            if (idx !== -1) {
              dropsStore[idx] = { ...dropsStore[idx], ...values }
            }
          }
          return Promise.resolve()
        }),
    }),

    // db.query.<table>.findFirst({ where })  /  findMany({ where, orderBy })
    query: {
      drops: {
        findFirst: ({ where }: any) => {
          const id = where.__id
          const found = dropsStore.find((d) => d.id === id)
          return Promise.resolve(found ? { ...found } : null)
        },
      },
      chunks: {
        findMany: ({ where }: any) => {
          const dropId = where.__id
          return Promise.resolve(
            chunksStore
              .filter((c) => c.drop_id === dropId)
              .sort((a, b) => a.chunk_index - b.chunk_index),
          )
        },
      },
    },
  }

  return { db }
})

// ---------------------------------------------------------------------------
// Mock: drizzle-orm operators  (eq, and, asc)
// We need `eq(column, value)` to produce a predicate object our mock can read.
// ---------------------------------------------------------------------------
vi.mock('drizzle-orm', () => ({
  eq: (_col: any, value: any) => ({ __id: value }),
  and: (...args: any[]) => args[0],
  asc: (col: any) => col,
}))

// ---------------------------------------------------------------------------
// Mock: ../db/schema.js  — lightweight stand-ins with _name for identification
// ---------------------------------------------------------------------------
vi.mock('../src/db/schema.js', () => ({
  drops: { _name: 'drops', id: 'drops.id' },
  chunks: { _name: 'chunks', id: 'chunks.id', drop_id: 'chunks.drop_id', chunk_index: 'chunks.chunk_index' },
}))

// ---------------------------------------------------------------------------
// Mock: rate-limit middleware (no-op in tests)
// ---------------------------------------------------------------------------
vi.mock('../src/middleware/rate-limit.js', () => ({
  rateLimit: () => async (_c: any, next: any) => next(),
}))

// ---------------------------------------------------------------------------
// Import the Hono app under test AFTER all mocks are registered
// ---------------------------------------------------------------------------
const { default: dropsApp } = await import('../src/routes/drops.js')
import { Hono } from 'hono'

// Mount the drops router at /drops, matching how the real app mounts it
const app = new Hono()
app.route('/drops', dropsApp)

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function json(body: object) {
  return new Request('http://localhost/drops', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function validDropBody(overrides: Record<string, any> = {}) {
  return {
    encrypted_blob: 'Y2lwaGVydGV4dA==',
    iv: 'aXZkYXRh',
    expiry: '24h' as const,
    burn_after_read: false,
    content_type: 'text' as const,
    size: 128,
    ...overrides,
  }
}

/** Seed a drop directly into the in-memory store */
function seedDrop(overrides: Partial<StoredDrop> = {}): StoredDrop {
  const drop: StoredDrop = {
    id: 'test-drop-1',
    encrypted_blob: 'Y2lwaGVydGV4dA==',
    iv: 'aXZkYXRh',
    salt: null,
    created_at: new Date(),
    expires_at: new Date(Date.now() + 86_400_000), // +24 h
    max_views: null,
    current_views: 0,
    burn_after_read: false,
    password_hash: null,
    content_type: 'text',
    file_name: null,
    size: 128,
    total_chunks: 0,
    ...overrides,
  }
  dropsStore.push(drop)
  return drop
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

beforeEach(() => {
  dropsStore = []
  chunksStore = []
})

// ---- POST /drops — create a drop ----

describe('POST /drops', () => {
  it('creates a drop successfully (201)', async () => {
    const res = await app.request(json(validDropBody()))
    expect(res.status).toBe(201)
    const data = await res.json()
    expect(data).toHaveProperty('id')
    expect(data).toHaveProperty('expires_at')
    expect(typeof data.id).toBe('string')
    expect(dropsStore).toHaveLength(1)
    expect(dropsStore[0].encrypted_blob).toBe('Y2lwaGVydGV4dA==')
  })

  it('rejects a drop exceeding the size limit (413)', async () => {
    const res = await app.request(
      json(validDropBody({ size: 200 * 1024 * 1024 })), // 200 MB
    )
    expect(res.status).toBe(413)
    const data = await res.json()
    expect(data.error).toBe('too_large')
    expect(dropsStore).toHaveLength(0)
  })
})

// ---- GET /drops/:id ----

describe('GET /drops/:id', () => {
  it('returns 404 for a non-existent drop', async () => {
    const res = await app.request(new Request('http://localhost/drops/nonexistent'))
    expect(res.status).toBe(404)
    const data = await res.json()
    expect(data.error).toBe('not_found')
  })

  it('fetches an existing drop successfully', async () => {
    const drop = seedDrop({ id: 'get-ok' })
    const res = await app.request(new Request('http://localhost/drops/get-ok'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.id).toBe('get-ok')
    expect(data.encrypted_blob).toBe(drop.encrypted_blob)
    expect(data.iv).toBe(drop.iv)
    expect(data.metadata.current_views).toBe(1)
  })

  it('returns 410 for an expired drop', async () => {
    seedDrop({
      id: 'expired-drop',
      expires_at: new Date(Date.now() - 1000), // in the past
    })
    const res = await app.request(new Request('http://localhost/drops/expired-drop'))
    expect(res.status).toBe(410)
    const data = await res.json()
    expect(data.error).toBe('expired')
    // drop should be cleaned up
    expect(dropsStore.find((d) => d.id === 'expired-drop')).toBeUndefined()
  })

  it('returns 410 when view limit is exceeded', async () => {
    seedDrop({
      id: 'maxed-drop',
      max_views: 3,
      current_views: 3,
    })
    const res = await app.request(new Request('http://localhost/drops/maxed-drop'))
    expect(res.status).toBe(410)
    const data = await res.json()
    expect(data.error).toBe('view_limit')
    expect(dropsStore.find((d) => d.id === 'maxed-drop')).toBeUndefined()
  })

  it('deletes the drop after read when burn_after_read is true', async () => {
    seedDrop({ id: 'burn-drop', burn_after_read: true })
    const res = await app.request(new Request('http://localhost/drops/burn-drop'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.id).toBe('burn-drop')
    // Should be gone from the store
    expect(dropsStore.find((d) => d.id === 'burn-drop')).toBeUndefined()
  })

  it('returns 401 for a password-protected drop via GET', async () => {
    seedDrop({ id: 'pw-drop', password_hash: 'secret123' })
    const res = await app.request(new Request('http://localhost/drops/pw-drop'))
    expect(res.status).toBe(401)
    const data = await res.json()
    expect(data.error).toBe('password_required')
  })
})

// ---- GET /drops/:id/meta ----

describe('GET /drops/:id/meta', () => {
  it('returns metadata without incrementing views', async () => {
    seedDrop({ id: 'meta-drop', current_views: 2 })
    const res = await app.request(new Request('http://localhost/drops/meta-drop/meta'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.id).toBe('meta-drop')
    expect(data.current_views).toBe(2) // unchanged
    // Verify current_views is still 2 in store
    expect(dropsStore.find((d) => d.id === 'meta-drop')!.current_views).toBe(2)
  })

  it('returns 404 for a non-existent drop', async () => {
    const res = await app.request(new Request('http://localhost/drops/nope/meta'))
    expect(res.status).toBe(404)
  })

  it('returns 410 for an expired drop', async () => {
    seedDrop({ id: 'expired-meta', expires_at: new Date(Date.now() - 1000) })
    const res = await app.request(new Request('http://localhost/drops/expired-meta/meta'))
    expect(res.status).toBe(410)
  })
})

// ---- DELETE /drops/:id ----

describe('DELETE /drops/:id', () => {
  it('deletes an existing drop', async () => {
    seedDrop({ id: 'del-drop' })
    expect(dropsStore).toHaveLength(1)
    const res = await app.request(
      new Request('http://localhost/drops/del-drop', { method: 'DELETE' }),
    )
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.deleted).toBe(true)
    expect(dropsStore).toHaveLength(0)
  })

  it('returns success even if the drop does not exist', async () => {
    const res = await app.request(
      new Request('http://localhost/drops/ghost', { method: 'DELETE' }),
    )
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.deleted).toBe(true)
  })
})

// ---- POST /drops/:id/access — password-protected access ----

describe('POST /drops/:id/access', () => {
  it('returns 401 when no password is provided for a protected drop', async () => {
    seedDrop({ id: 'pw-access', password_hash: 'correctpassword' })
    const res = await app.request(
      new Request('http://localhost/drops/pw-access/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    )
    expect(res.status).toBe(401)
    const data = await res.json()
    expect(data.error).toBe('password_required')
  })

  it('returns 403 when wrong password is provided', async () => {
    seedDrop({ id: 'pw-wrong', password_hash: 'correctpassword' })
    const res = await app.request(
      new Request('http://localhost/drops/pw-wrong/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrongpassword' }),
      }),
    )
    expect(res.status).toBe(403)
    const data = await res.json()
    expect(data.error).toBe('wrong_password')
  })

  it('returns the drop when correct password is provided', async () => {
    seedDrop({ id: 'pw-ok', password_hash: 'correctpassword' })
    const res = await app.request(
      new Request('http://localhost/drops/pw-ok/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'correctpassword' }),
      }),
    )
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data.id).toBe('pw-ok')
    expect(data.metadata.password_protected).toBe(true)
    expect(data.metadata.current_views).toBe(1)
  })

  it('returns 404 for a non-existent drop', async () => {
    const res = await app.request(
      new Request('http://localhost/drops/nope/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      }),
    )
    expect(res.status).toBe(404)
  })
})

// ---- POST /drops/chunks — upload a chunk ----

describe('POST /drops/chunks', () => {
  it('uploads a chunk for a chunked drop (201)', async () => {
    seedDrop({ id: 'chunked-drop', total_chunks: 3 })

    const res = await app.request(
      new Request('http://localhost/drops/chunks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drop_id: 'chunked-drop',
          chunk_index: 0,
          encrypted_blob: 'Y2h1bmsx',
          iv: 'Y2h1bmtpdg==',
        }),
      }),
    )
    expect(res.status).toBe(201)
    const data = await res.json()
    expect(data).toHaveProperty('id')
    expect(data.chunk_index).toBe(0)
    expect(chunksStore).toHaveLength(1)
    expect(chunksStore[0].drop_id).toBe('chunked-drop')
  })

  it('returns 404 when the parent drop does not exist', async () => {
    const res = await app.request(
      new Request('http://localhost/drops/chunks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drop_id: 'nonexistent',
          chunk_index: 0,
          encrypted_blob: 'Y2h1bmsx',
          iv: 'Y2h1bmtpdg==',
        }),
      }),
    )
    expect(res.status).toBe(404)
  })

  it('returns 400 when the drop is not chunked', async () => {
    seedDrop({ id: 'not-chunked', total_chunks: 0 })
    const res = await app.request(
      new Request('http://localhost/drops/chunks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drop_id: 'not-chunked',
          chunk_index: 0,
          encrypted_blob: 'Y2h1bmsx',
          iv: 'Y2h1bmtpdg==',
        }),
      }),
    )
    expect(res.status).toBe(400)
    const data = await res.json()
    expect(data.error).toBe('bad_request')
  })
})
