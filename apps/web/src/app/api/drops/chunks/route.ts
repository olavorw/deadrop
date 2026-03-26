import { NextRequest, NextResponse } from 'next/server'
import { nanoid } from 'nanoid'
import { eq } from 'drizzle-orm'
import { CreateChunkRequest } from '@deadrop/types'
import { db } from '@/db'
import { drops, chunks } from '@/db/schema'

// POST /api/drops/chunks — upload a chunk for a chunked drop
export async function POST(request: NextRequest) {
  const body = await request.json()
  const parsed = CreateChunkRequest.safeParse(body)

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'validation_error', message: parsed.error.issues[0]?.message ?? 'Invalid request' },
      { status: 400 },
    )
  }

  const data = parsed.data

  const drop = await db.query.drops.findFirst({
    where: eq(drops.id, data.drop_id),
  })

  if (!drop) {
    return NextResponse.json({ error: 'not_found', message: 'Drop not found' }, { status: 404 })
  }

  if (drop.total_chunks === 0) {
    return NextResponse.json(
      { error: 'bad_request', message: 'Drop is not chunked' },
      { status: 400 },
    )
  }

  const chunkId = nanoid(16)
  await db.insert(chunks).values({
    id: chunkId,
    drop_id: data.drop_id,
    chunk_index: data.chunk_index,
    encrypted_blob: data.encrypted_blob,
    iv: data.iv,
  })

  return NextResponse.json({ id: chunkId, chunk_index: data.chunk_index }, { status: 201 })
}
