import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { DropAccessRequest } from '@deadrop/types'
import { verifyPassword } from '@deadrop/crypto/node'
import { db } from '@/db'
import { drops } from '@/db/schema'

type RouteParams = { params: Promise<{ id: string }> }

function buildDropResponse(drop: typeof drops.$inferSelect, currentViews: number) {
  return {
    id: drop.id,
    encrypted_blob: drop.encrypted_blob,
    iv: drop.iv,
    salt: drop.salt,
    metadata: {
      id: drop.id,
      created_at: drop.created_at.toISOString(),
      expires_at: drop.expires_at.toISOString(),
      max_views: drop.max_views,
      current_views: currentViews,
      burn_after_read: drop.burn_after_read,
      password_protected: drop.password_hash !== null,
      content_type: drop.content_type as 'text' | 'file',
      file_name: drop.file_name,
      size: drop.size,
      total_chunks: drop.total_chunks,
    },
  }
}

async function fetchAndValidateDrop(id: string) {
  const drop = await db.query.drops.findFirst({
    where: eq(drops.id, id),
  })

  if (!drop) {
    return { error: NextResponse.json({ error: 'not_found', message: 'Drop not found or has expired' }, { status: 404 }) }
  }

  if (new Date() > drop.expires_at) {
    await db.delete(drops).where(eq(drops.id, id))
    return { error: NextResponse.json({ error: 'expired', message: 'This drop has expired' }, { status: 410 }) }
  }

  if (drop.max_views !== null && drop.current_views >= drop.max_views) {
    await db.delete(drops).where(eq(drops.id, id))
    return { error: NextResponse.json({ error: 'view_limit', message: 'This drop has reached its view limit' }, { status: 410 }) }
  }

  return { drop }
}

// GET /api/drops/[id] — fetch drop (no password)
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params

  const result = await fetchAndValidateDrop(id)
  if (result.error) return result.error
  const drop = result.drop!

  if (drop.password_hash) {
    return NextResponse.json(
      { error: 'password_required', message: 'This drop requires a password. Use POST /:id/access' },
      { status: 401 },
    )
  }

  await db
    .update(drops)
    .set({ current_views: drop.current_views + 1 })
    .where(eq(drops.id, id))

  const response = buildDropResponse(drop, drop.current_views + 1)

  if (drop.burn_after_read) {
    await db.delete(drops).where(eq(drops.id, id))
  }

  return NextResponse.json(response)
}

// POST /api/drops/[id] — access with password
export async function POST(request: NextRequest, { params }: RouteParams) {
  const { id } = await params

  const body = await request.json()
  const parsed = DropAccessRequest.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'validation_error', message: 'Invalid request' },
      { status: 400 },
    )
  }

  const { password } = parsed.data

  const result = await fetchAndValidateDrop(id)
  if (result.error) return result.error
  const drop = result.drop!

  if (drop.password_hash) {
    if (!password) {
      return NextResponse.json(
        { error: 'password_required', message: 'This drop requires a password' },
        { status: 401 },
      )
    }
    if (!verifyPassword(password, drop.password_hash)) {
      return NextResponse.json(
        { error: 'wrong_password', message: 'Incorrect password' },
        { status: 403 },
      )
    }
  }

  await db
    .update(drops)
    .set({ current_views: drop.current_views + 1 })
    .where(eq(drops.id, id))

  const response = buildDropResponse(drop, drop.current_views + 1)

  if (drop.burn_after_read) {
    await db.delete(drops).where(eq(drops.id, id))
  }

  return NextResponse.json(response)
}

// DELETE /api/drops/[id] — delete a drop
export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params
  await db.delete(drops).where(eq(drops.id, id))
  return NextResponse.json({ deleted: true })
}
