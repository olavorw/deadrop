import { drizzle as drizzleNeon } from 'drizzle-orm/neon-http'
import { neon } from '@neondatabase/serverless'
import { drizzle as drizzlePg } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

function createDb() {
  // On Vercel, POSTGRES_URL is set by the Neon Marketplace integration
  const vercelUrl = process.env.POSTGRES_URL
  if (vercelUrl) {
    const sql = neon(vercelUrl)
    return drizzleNeon(sql, { schema })
  }

  // Local dev fallback: use postgres-js driver with DATABASE_URL
  const connectionString =
    process.env.DATABASE_URL ?? 'postgres://deadrop:deadrop@localhost:5432/deadrop'
  const client = postgres(connectionString)
  return drizzlePg(client, { schema })
}

export const db = createDb()
