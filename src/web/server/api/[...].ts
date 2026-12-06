import { sessionAfterRejectedToken, sessionWithFreshToken } from "../utils/refresh"

const ALLOWED_PREFIXES = ['/v1']
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE']
const REQUEST_HEADERS = [
  'accept',
  'accept-language',
  'if-match',
  'if-none-match',
  'if-modified-since',
  'if-unmodified-since',
  'range',
  'if-range'
]
const BODY_HEADERS = ['content-type', 'content-length', 'content-encoding']
const DROPPED_RESPONSE_HEADERS = ['set-cookie', 'connection', 'keep-alive', 'transfer-encoding', 'upgrade']
// Only a request without a body can be sent twice: a streamed body is gone after the first send.
const RETRYABLE_METHODS = ['GET', 'HEAD']

// The API refused the token itself (expired, bad signature), not the request.
const rejectsToken = (response: Response) =>
  response.status === 401 && /^\s*Bearer\b.*\berror="invalid_token"/i.test(response.headers.get('www-authenticate') ?? '')

function upstreamUrl(path: string, apiBase: string): URL | null {
  if (!path.startsWith('/api')) return null

  const base = new URL(apiBase)
  let url: URL

  try {
    url = new URL(path.slice('/api'.length), base)
  } catch {
    return null
  }

  if (url.origin !== base.origin || /%2f|%5c/i.test(url.pathname)) return null

  const allowed = ALLOWED_PREFIXES.some((prefix) => url.pathname === prefix || url.pathname.startsWith(`${prefix}/`))

  return allowed ? url : null
}

export default defineEventHandler(async (event) => {
  if (!METHODS.includes(event.method)) {
    setResponseHeader(event, 'Allow', METHODS.join(' '))
    throw createError({ status: 405, statusText: 'Method not allowed' })
  }

  const target = upstreamUrl(event.node.req.originalUrl, useRuntimeConfig().apiBaseUrl)

  if (!target) throw createError({ status: 404, statusText: 'Not found' })

  const sessionId = getCookie(event, '__Host-session')
  const session = sessionId ? await sessionWithFreshToken(sessionId) : null

  if (!sessionId || !session) {
    if (sessionId) deleteCookie(event, '__Host-session', { secure: true, path: '/' })

    throw createError({ status: 401, statusText: 'Not signed in' })
  }

  const body = getRequestWebStream(event)
  const headers = new Headers()

  for (const name of body ? [...REQUEST_HEADERS, ...BODY_HEADERS] : REQUEST_HEADERS) {
    const value = getRequestHeader(event, name)
    if (value) headers.set(name, value)
  }

  headers.set('authorization', `Bearer ${session.accessToken}`)

  const forwardedFor = [getRequestHeader(event, 'x-forwarded-for'), getRequestIP(event)].filter(Boolean).join(', ')

  if (forwardedFor) headers.set('x-forwarded-for', forwardedFor)

  headers.set('via', [getRequestHeader(event, 'via'), `${event.node.req.httpVersion} nuxt`].filter(Boolean).join(', '))

  const hex = () => crypto.randomUUID().replaceAll('-', '')

  headers.set('traceparent', `00-${hex()}-${hex().slice(0, 16)}-01`)

  const init: RequestInit & { duplex?: 'half' } = { method: event.method, headers, body, duplex: body ? 'half' : undefined, redirect: 'manual' }
  const forward = () => fetch(target, init).catch((error) => {
    throw createError({ status: 502, statusText: 'Bad Gateway', cause: error })
  })

  let response = await forward()

  // Retry-on-401 is a fallback only: the refresh before forwarding is the normal path. A second 401
  // passes through unchanged.
  if (RETRYABLE_METHODS.includes(event.method) && rejectsToken(response)) {
    const renewed = await sessionAfterRejectedToken(sessionId, session.accessToken)

    if (renewed && renewed.accessToken !== session.accessToken) {
      await response.body?.cancel()
      headers.set('authorization', `Bearer ${renewed.accessToken}`)
      response = await forward()
    }
  }

  // sendProxy copies the upstream response, which was already fetched above.
  return sendProxy(event, target.href, {
    fetch: async () => response,
    onResponse(_event, response) {
      for (const name of DROPPED_RESPONSE_HEADERS) {
        removeResponseHeader(event, name)
      }

      if (!response.headers.has('cache-control')) setResponseHeader(event, 'Cache-Control', 'private, no-store')
    }
  })
})
