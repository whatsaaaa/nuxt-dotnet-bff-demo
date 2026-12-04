import * as client from 'openid-client'
import { createSession, removeSession, takeLoginAttempt } from '~~/server/utils/session'

function logFailure(reason: string, fields: Record<string, unknown> = {}) {
  const line: Record<string, string> = { reason }

  for (const [name, value] of Object.entries(fields)) {
    if (typeof value === 'string') line[name] = value.replace(/[^\x20-\x7E]/g, '?').slice(0, 200)

    console.error('OIDC callback failed', line)
  }
}

export default defineEventHandler(async (event) => {
  const { oidc, sessionMaxAge } = useRuntimeConfig(event)
  const config = await oidcConfig(oidc)

  const attemptId = getCookie(event, '__Host-login')
  const attempt = attemptId ? await takeLoginAttempt(attemptId) : null

  deleteCookie(event, '__Host-login', { secure: true, path: '/' })

  const query = getQuery(event)

  if (query.error !== undefined) {
    logFailure('provider returned error', {
      error: query.error,
      description: query.error_description,
      attempt: attempt ? 'found' : 'missing'
    })
  }

  if (!attempt) {
    logFailure('no valid login attempt')
    throw createError({ status: 400, statusText: 'Login expired, start again' })
  }

  const currentUrl = new URL(oidc.redirectUri)
  currentUrl.search = getRequestURL(event).search

  const tokens = await client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: attempt.codeVerifier,
    expectedState: attempt.state
  }).catch((error) => {
    logFailure('code exchange failed', {
      error: error?.error,
      description: error?.error_description,
      code: error?.code,
      message: error?.message,
    })
    throw createError({ status: 400, statusText: 'Login failed' })
  })

  const previousId = getCookie(event, '__Host-session')
  if (previousId) await removeSession(previousId)

  const sessionId = await createSession({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    idToken: tokens.id_token,
    expiresAt: Date.now() + (tokens.expires_in ?? 0) * 1000,
  }, sessionMaxAge)

  setCookie(event, '__Host-session', sessionId, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: sessionMaxAge
  })

  return sendRedirect(event, attempt.returnTo, 302)
})
