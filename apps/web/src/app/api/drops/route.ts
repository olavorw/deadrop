import { NextRequest, NextResponse } from 'next/server'
import { nanoid } from 'nanoid'
import { eq } from 'drizzle-orm'
import { CreateDropRequest, getExpiryDate, MAX_DROP_SIZE } from '@deadrop/types'
import { db } from '@/db'
import { drops } from '@/db/schema'

// POST /api/drops — create a new drop
export async function POST(request: NextRequest) {
  const body = await request.json()
  const parsed = CreateDropRequest.safeParse(body)

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'validation_error', message: parsed.error.issues[0]?.message ?? 'Invalid request' },
      { status: 400 },
    )
  }

  const data = parsed.data

  if (data.size > MAX_DROP_SIZE) {
    return NextResponse.json(
      { error: 'too_large', message: 'Drop exceeds maximum size of 100MB' },
      { status: 413 },
    )
  }

  const id = nanoid(12)
  const expires_at = getExpiryDate(data.expiry, data.custom_expiry_minutes)

  await db.insert(drops).values({
    id,
    encrypted_blob: data.encrypted_blob,
    iv: data.iv,
    salt: data.salt ?? null,
    expires_at,
    max_views: data.max_views ?? null,
    burn_after_read: data.burn_after_read,
    password_hash: data.password_hash ?? null,
    content_type: data.content_type,
    file_name: data.file_name ?? null,
    size: data.size,
    total_chunks: data.total_chunks ?? 0,
  })

  return NextResponse.json({ id, expires_at: expires_at.toISOString() }, { status: 201 })
}
