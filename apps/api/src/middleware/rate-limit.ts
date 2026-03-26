import type { Context, Next } from 'hono'

interface RateLimitEntry {
  count: number
  resetAt: number
}

const stores = new Map<string, Map<string, RateLimitEntry>>()

function getStore(name: string): Map<string, RateLimitEntry> {
  let store = stores.get(name)
  if (!store) {
    store = new Map()
    stores.set(name, store)
  }
  return store
}

export function rateLimit(opts: { name: string; max: number; windowMs: number }) {
  const store = getStore(opts.name)

  // Clean up expired entries periodically
  setInterval(() => {
    const now = Date.now()
    for (const [key, entry] of store) {
      if (now > entry.resetAt) store.delete(key)
    }
  }, 60_000).unref()

  return async (c: Context, next: Next) => {
    const ip =
      c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ??
      c.req.header('x-real-ip') ??
      'unknown'

    const now = Date.now()
    let entry = store.get(ip)

    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + opts.windowMs }
      store.set(ip, entry)
    }

    entry.count++

    const remaining = Math.max(0, opts.max - entry.count)
    const retryAfter = Math.ceil((entry.resetAt - now) / 1000)

    c.header('X-RateLimit-Limit', opts.max.toString())
    c.header('X-RateLimit-Remaining', remaining.toString())
    c.header('X-RateLimit-Reset', Math.ceil(entry.resetAt / 1000).toString())

    if (entry.count > opts.max) {
      c.header('Retry-After', retryAfter.toString())
      return c.json(
        { error: 'rate_limit', message: `Too many requests. Retry after ${retryAfter}s.` },
        429,
      )
    }

    await next()
  }
}
