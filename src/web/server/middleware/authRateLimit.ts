import { clientAddress } from "../utils/clientAddress"
import { rateLimitKey, takeRequest } from "../utils/rateLimit"

export default defineEventHandler((event) => {
  const queryStart = event.path.indexOf('?')
  const path = queryStart === -1 ? event.path : event.path.slice(0, queryStart)

  if (path !== '/auth' && !path.startsWith('/auth/')) return
  // /auth/me only reads the session and runs on every page render, where SSR's in-process requests
  // all share the client address 'unknown'. Counting it would spend the login budget site-wide.
  if (path === '/auth/me') return

  const { authRateLimit, trustedProxyHops } = useRuntimeConfig(event)
  const key = rateLimitKey(clientAddress(event, trustedProxyHops))
  const { allowed, retryAfter } = takeRequest(key, authRateLimit.requests, authRateLimit.windowSeconds)

  if (!allowed) {
    setResponseHeader(event, 'Retry-After', retryAfter)
    setResponseHeader(event, 'Cache-Control', 'no-store')

    throw createError({ status: 429, statusText: 'Too many requests' })
  }
})
