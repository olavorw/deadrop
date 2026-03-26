import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { db } from '@/db'
import { drops } from '@/db/schema'

type RouteParams = { params: Promise<{ id: string }> }

// GET /api/drops/[id]/meta — metadata only, no view increment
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

  return NextResponse.json({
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
}
