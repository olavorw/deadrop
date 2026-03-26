import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { eq, and, asc } from 'drizzle-orm'
import { nanoid } from 'nanoid'
import {
  CreateDropRequest,
  CreateChunkRequest,
  DropAccessRequest,
  getExpiryDate,
  MAX_DROP_SIZE,
} from '@deadrop/types'
import { db } from '../db/index.js'
import { drops, chunks } from '../db/schema.js'
import { rateLimit } from '../middleware/rate-limit.js'
import { verifyPassword } from '@deadrop/crypto/node'

const app = new Hono()

// Rate limiters
const createLimiter = rateLimit({ name: 'create', max: 10, windowMs: 60_000 })
const readLimiter = rateLimit({ name: 'read', max: 30, windowMs: 60_000 })

// Create a new drop
app.post('/', createLimiter, zValidator('json', CreateDropRequest), async (c) => {
  const body = c.req.valid('json')

  // Enforce size limit
  if (body.size > MAX_DROP_SIZE) {
    return c.json({ error: 'too_large', message: 'Drop exceeds maximum size of 100MB' }, 413)
  }

  const id = nanoid(12)
  const expires_at = getExpiryDate(body.expiry, body.custom_expiry_minutes)

  await db.insert(drops).values({
    id,
    encrypted_blob: body.encrypted_blob,
    iv: body.iv,
    salt: body.salt ?? null,
    expires_at,
    max_views: body.max_views ?? null,
    burn_after_read: body.burn_after_read,
    password_hash: body.password_hash ?? null,
    content_type: body.content_type,
    file_name: body.file_name ?? null,
    size: body.size,
    total_chunks: body.total_chunks ?? 0,
  })

  return c.json({ id, expires_at: expires_at.toISOString() }, 201)
})

// Upload a chunk for a chunked drop
app.post('/chunks', createLimiter, zValidator('json', CreateChunkRequest), async (c) => {
  const body = c.req.valid('json')

  // Verify the drop exists
  const drop = await db.query.drops.findFirst({
    where: eq(drops.id, body.drop_id),
  })

  if (!drop) {
    return c.json({ error: 'not_found', message: 'Drop not found' }, 404)
  }

  if (drop.total_chunks === 0) {
    return c.json({ error: 'bad_request', message: 'Drop is not chunked' }, 400)
  }

  const chunkId = nanoid(16)
  await db.insert(chunks).values({
    id: chunkId,
    drop_id: body.drop_id,
    chunk_index: body.chunk_index,
    encrypted_blob: body.encrypted_blob,
    iv: body.iv,
  })

  return c.json({ id: chunkId, chunk_index: body.chunk_index }, 201)
})

// Get a drop by ID (with optional password verification)
app.post('/:id/access', readLimiter, zValidator('json', DropAccessRequest), async (c) => {
  const id = c.req.param('id')!
  const { password } = c.req.valid('json')

  const drop = await db.query.drops.findFirst({
    where: eq(drops.id, id),
  })

  if (!drop) {
    return c.json({ error: 'not_found', message: 'Drop not found or has expired' }, 404)
  }

  // Check expiry
  if (new Date() > drop.expires_at) {
    await db.delete(drops).where(eq(drops.id, id))
    return c.json({ error: 'expired', message: 'This drop has expired' }, 410)
  }

  // Check view limit
  if (drop.max_views !== null && drop.current_views >= drop.max_views) {
    await db.delete(drops).where(eq(drops.id, id))
    return c.json({ error: 'view_limit', message: 'This drop has reached its view limit' }, 410)
  }

  // Password check
  if (drop.password_hash) {
    if (!password) {
      return c.json({ error: 'password_required', message: 'This drop requires a password' }, 401)
    }
    if (!verifyPassword(password, drop.password_hash)) {
      return c.json({ error: 'wrong_password', message: 'Incorrect password' }, 403)
    }
  }

  // Increment view count
  await db
    .update(drops)
    .set({ current_views: drop.current_views + 1 })
    .where(eq(drops.id, id))

  const response = {
    id: drop.id,
    encrypted_blob: drop.encrypted_blob,
    iv: drop.iv,
    salt: drop.salt,
    metadata: {
      id: drop.id,
      created_at: drop.created_at.toISOString(),
      expires_at: drop.expires_at.toISOString(),
      max_views: drop.max_views,
      current_views: drop.current_views + 1,
      burn_after_read: drop.burn_after_read,
      password_protected: drop.password_hash !== null,
      content_type: drop.content_type as 'text' | 'file',
      file_name: drop.file_name,
      size: drop.size,
      total_chunks: drop.total_chunks,
    },
  }

  // If burn after read, delete immediately after serving
  if (drop.burn_after_read) {
    await db.delete(drops).where(eq(drops.id, id))
  }

  return c.json(response)
})

// Legacy GET access (no password)
app.get('/:id', readLimiter, async (c) => {
  const id = c.req.param('id')!

  const drop = await db.query.drops.findFirst({
    where: eq(drops.id, id),
  })

  if (!drop) {
    return c.json({ error: 'not_found', message: 'Drop not found or has expired' }, 404)
  }

  if (new Date() > drop.expires_at) {
    await db.delete(drops).where(eq(drops.id, id))
    return c.json({ error: 'expired', message: 'This drop has expired' }, 410)
  }

  if (drop.max_views !== null && drop.current_views >= drop.max_views) {
    await db.delete(drops).where(eq(drops.id, id))
    return c.json({ error: 'view_limit', message: 'This drop has reached its view limit' }, 410)
  }

  // If password protected, require POST /access
  if (drop.password_hash) {
    return c.json({ error: 'password_required', message: 'This drop requires a password. Use POST /:id/access' }, 401)
  }

  await db
    .update(drops)
    .set({ current_views: drop.current_views + 1 })
    .where(eq(drops.id, id))

  const response = {
    id: drop.id,
    encrypted_blob: drop.encrypted_blob,
    iv: drop.iv,
    salt: drop.salt,
    metadata: {
      id: drop.id,
      created_at: drop.created_at.toISOString(),
      expires_at: drop.expires_at.toISOString(),
      max_views: drop.max_views,
      current_views: drop.current_views + 1,
      burn_after_read: drop.burn_after_read,
      password_protected: false,
      content_type: drop.content_type as 'text' | 'file',
      file_name: drop.file_name,
      size: drop.size,
      total_chunks: drop.total_chunks,
    },
  }

  if (drop.burn_after_read) {
    await db.delete(drops).where(eq(drops.id, id))
  }

  return c.json(response)
})

// Get chunks for a drop
app.get('/:id/chunks', readLimiter, async (c) => {
  const id = c.req.param('id')!

  const drop = await db.query.drops.findFirst({
    where: eq(drops.id, id),
  })

  if (!drop) {
    return c.json({ error: 'not_found', message: 'Drop not found' }, 404)
  }

  if (new Date() > drop.expires_at) {
    await db.delete(drops).where(eq(drops.id, id))
    return c.json({ error: 'expired', message: 'This drop has expired' }, 410)
  }

  const dropChunks = await db.query.chunks.findMany({
    where: eq(chunks.drop_id, id),
    orderBy: [asc(chunks.chunk_index)],
  })

  return c.json({
    chunks: dropChunks.map((ch) => ({
      chunk_index: ch.chunk_index,
      encrypted_blob: ch.encrypted_blob,
      iv: ch.iv,
    })),
  })
})

// Get drop metadata only (doesn't count as a view)
app.get('/:id/meta', readLimiter, async (c) => {
  const id = c.req.param('id')!

  const drop = await db.query.drops.findFirst({
    where: eq(drops.id, id),
  })

  if (!drop) {
    return c.json({ error: 'not_found', message: 'Drop not found' }, 404)
  }

  if (new Date() > drop.expires_at) {
    await db.delete(drops).where(eq(drops.id, id))
    return c.json({ error: 'expired', message: 'This drop has expired' }, 410)
  }

  return c.json({
    id: drop.id,
    created_at: drop.created_at.toISOString(),
    expires_at: drop.expires_at.toISOString(),
    max_views: drop.max_views,
    current_views: drop.current_views,
    burn_after_read: drop.burn_after_read,
    password_protected: drop.password_hash !== null,
    content_type: drop.content_type,
    file_name: drop.file_name,
    size: drop.size,
    total_chunks: drop.total_chunks,
  })
})

// Delete a drop
app.delete('/:id', async (c) => {
  const id = c.req.param('id')!
  await db.delete(drops).where(eq(drops.id, id))
  return c.json({ deleted: true })
})

export default app
