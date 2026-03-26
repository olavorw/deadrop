import type { Context, Next } from 'hono'

export async function securityHeaders(c: Context, next: Next) {
  await next()

  c.header('X-Content-Type-Options', 'nosniff')
  c.header('X-Frame-Options', 'DENY')
  c.header('X-XSS-Protection', '0')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  c.header(
    'Content-Security-Policy',
    "default-src 'none'; frame-ancestors 'none'",
  )
  c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
}
