import { NextRequest, NextResponse } from 'next/server'
import { eq, asc } from 'drizzle-orm'
import { db } from '@/db'
import { drops, chunks } from '@/db/schema'

type RouteParams = { params: Promise<{ id: string }> }

// GET /api/drops/[id]/chunks — get all chunks for a drop
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params

  const drop = await db.query.drops.findFirst({
    where: eq(drops.id, id),
  })

  if (!drop) {
    return NextResponse.json({ error: 'not_found', message: 'Drop not found' }, { status: 404 })
  }

  if (new Date() > drop.expires_at) {
    await db.delete(drops).where(eq(drops.id, id))
    return NextResponse.json({ error: 'expired', message: 'This drop has expired' }, { status: 410 })
  }

  const dropChunks = await db.query.chunks.findMany({
    where: eq(chunks.drop_id, id),
    orderBy: [asc(chunks.chunk_index)],
  })

  return NextResponse.json({
    chunks: dropChunks.map((ch) => ({
      chunk_index: ch.chunk_index,
      encrypted_blob: ch.encrypted_blob,
      iv: ch.iv,
    })),
  })
}
