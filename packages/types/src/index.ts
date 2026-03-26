import { z } from 'zod'

// --- Drop schemas ---

export const ExpiryOption = z.enum(['1h', '24h', '7d', '30d', 'custom'])
export type ExpiryOption = z.infer<typeof ExpiryOption>

export const CreateDropRequest = z.object({
  encrypted_blob: z.string().min(1, 'Encrypted blob is required'),
  iv: z.string().min(1, 'IV is required'),
  salt: z.string().optional(),
  expiry: ExpiryOption.default('24h'),
  custom_expiry_minutes: z.number().positive().optional(),
  max_views: z.number().int().positive().optional(),
  burn_after_read: z.boolean().default(false),
  password_protected: z.boolean().default(false),
  password_hash: z.string().optional(),
  content_type: z.enum(['text', 'file']).default('text'),
  file_name: z.string().optional(),
  size: z.number().int().nonnegative(),
  total_chunks: z.number().int().nonnegative().optional(),
})
export type CreateDropRequest = z.infer<typeof CreateDropRequest>

export const CreateChunkRequest = z.object({
  drop_id: z.string().min(1),
  chunk_index: z.number().int().nonnegative(),
  encrypted_blob: z.string().min(1),
  iv: z.string().min(1),
})
export type CreateChunkRequest = z.infer<typeof CreateChunkRequest>

export const DropMetadata = z.object({
  id: z.string(),
  created_at: z.string(),
  expires_at: z.string(),
  max_views: z.number().nullable(),
  current_views: z.number(),
  burn_after_read: z.boolean(),
  password_protected: z.boolean(),
  content_type: z.enum(['text', 'file']),
  file_name: z.string().nullable(),
  size: z.number(),
  total_chunks: z.number(),
})
export type DropMetadata = z.infer<typeof DropMetadata>

export const DropResponse = z.object({
  id: z.string(),
  encrypted_blob: z.string(),
  iv: z.string(),
  salt: z.string().nullable(),
  metadata: DropMetadata,
})
export type DropResponse = z.infer<typeof DropResponse>

export const ChunkResponse = z.object({
  chunk_index: z.number(),
  encrypted_blob: z.string(),
  iv: z.string(),
})
export type ChunkResponse = z.infer<typeof ChunkResponse>

export const CreateDropResponse = z.object({
  id: z.string(),
  expires_at: z.string(),
})
export type CreateDropResponse = z.infer<typeof CreateDropResponse>

export const DropAccessRequest = z.object({
  password: z.string().optional(),
})
export type DropAccessRequest = z.infer<typeof DropAccessRequest>

export const ErrorResponse = z.object({
  error: z.string(),
  message: z.string().optional(),
})
export type ErrorResponse = z.infer<typeof ErrorResponse>

// --- Constants ---

export const MAX_DROP_SIZE = 100 * 1024 * 1024 // 100MB
export const CHUNK_SIZE = 1024 * 1024 // 1MB

// --- Expiry helpers ---

export const EXPIRY_MS: Record<string, number> = {
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
}

export function getExpiryDate(expiry: string, customMinutes?: number): Date {
  if (expiry === 'custom' && customMinutes) {
    return new Date(Date.now() + customMinutes * 60 * 1000)
  }
  const ms = EXPIRY_MS[expiry] ?? EXPIRY_MS['24h']
  return new Date(Date.now() + ms)
}
