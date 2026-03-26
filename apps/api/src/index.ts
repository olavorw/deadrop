import 'dotenv/config'
import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import drops from './routes/drops.js'
import { securityHeaders } from './middleware/security.js'

const app = new Hono()

app.use('*', logger())
app.use('*', securityHeaders)

const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:3000'
app.use(
  '*',
  cors({
    origin: corsOrigin.split(',').map((o) => o.trim()),
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
    maxAge: 86400,
  }),
)

app.get('/', (c) => c.json({ name: 'deadrop-api', version: '0.2.0', status: 'ok' }))
app.get('/health', (c) => c.json({ status: 'ok' }))

app.route('/drops', drops)

const port = parseInt(process.env.PORT ?? '3001', 10)

console.log(`\n  ▓▓▓ deadrop api ▓▓▓`)
console.log(`  → listening on port ${port}`)
console.log(`  → CORS: ${corsOrigin}\n`)

serve({ fetch: app.fetch, port })
