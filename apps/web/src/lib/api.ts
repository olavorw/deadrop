import { API_URL } from './utils'
import type { CreateDropResponse, DropResponse, DropMetadata, ErrorResponse, ChunkResponse } from '@deadrop/types'

export async function createDrop(data: {
  encrypted_blob: string
  iv: string
  salt?: string
  expiry: string
  max_views?: number
  burn_after_read: boolean
  password_protected?: boolean
  password_hash?: string
  content_type: 'text' | 'file'
  file_name?: string
  size: number
  total_chunks?: number
}): Promise<CreateDropResponse> {
  const res = await fetch(`${API_URL}/drops`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const err: ErrorResponse = await res.json()
    throw new Error(err.message ?? err.error)
  }
  return res.json()
}

export async function uploadChunk(data: {
  drop_id: string
  chunk_index: number
  encrypted_blob: string
  iv: string
}): Promise<{ id: string; chunk_index: number }> {
  const res = await fetch(`${API_URL}/drops/chunks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const err: ErrorResponse = await res.json()
    throw new Error(err.message ?? err.error)
  }
  return res.json()
}

export async function getDrop(id: string, password?: string): Promise<DropResponse> {
  if (password) {
    const res = await fetch(`${API_URL}/drops/${id}/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    if (!res.ok) {
      const err: ErrorResponse = await res.json()
      throw new Error(err.message ?? err.error)
    }
    return res.json()
  }

  const res = await fetch(`${API_URL}/drops/${id}`)
  if (!res.ok) {
    const err: ErrorResponse = await res.json()
    throw new Error(err.message ?? err.error)
  }
  return res.json()
}

export async function getDropMeta(id: string): Promise<DropMetadata> {
  const res = await fetch(`${API_URL}/drops/${id}/meta`)
  if (!res.ok) {
    const err: ErrorResponse = await res.json()
    throw new Error(err.message ?? err.error)
  }
  return res.json()
}

export async function getChunks(id: string): Promise<{ chunks: ChunkResponse[] }> {
  const res = await fetch(`${API_URL}/drops/${id}/chunks`)
  if (!res.ok) {
    const err: ErrorResponse = await res.json()
    throw new Error(err.message ?? err.error)
  }
  return res.json()
}
