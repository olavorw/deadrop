import { pgTable, text, timestamp, integer, boolean } from 'drizzle-orm/pg-core'

export const drops = pgTable('drops', {
  id: text('id').primaryKey(),
  encrypted_blob: text('encrypted_blob').notNull(),
  iv: text('iv').notNull(),
  salt: text('salt'),
  created_at: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  expires_at: timestamp('expires_at', { withTimezone: true }).notNull(),
  max_views: integer('max_views'),
  current_views: integer('current_views').default(0).notNull(),
  burn_after_read: boolean('burn_after_read').default(false).notNull(),
  password_hash: text('password_hash'),
  content_type: text('content_type', { enum: ['text', 'file'] }).default('text').notNull(),
  file_name: text('file_name'),
  size: integer('size').default(0).notNull(),
  total_chunks: integer('total_chunks').default(0).notNull(),
})

export const chunks = pgTable('chunks', {
  id: text('id').primaryKey(),
  drop_id: text('drop_id')
    .notNull()
    .references(() => drops.id, { onDelete: 'cascade' }),
  chunk_index: integer('chunk_index').notNull(),
  encrypted_blob: text('encrypted_blob').notNull(),
  iv: text('iv').notNull(),
})

export type Drop = typeof drops.$inferSelect
export type NewDrop = typeof drops.$inferInsert
export type Chunk = typeof chunks.$inferSelect
export type NewChunk = typeof chunks.$inferInsert
