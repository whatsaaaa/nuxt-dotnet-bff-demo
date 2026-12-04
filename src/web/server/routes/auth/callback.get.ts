import * as client from 'openid-client'
import { createSession, takeLoginAttempt } from '~~/server/utils/session'

export default defineEventHandler(async (event) => {
  const { oidc } = useRuntimeConfig(event)
  const config = await oidcConfig(oidc)

  const attemptId = getCookie(event, '__Host-login')
  const attempt = attemptId ? await takeLoginAttempt(attemptId) : null

  deleteCookie(event, '__Host-login', { secure: true, path: '/' })

  if (!attempt) {
    throw createError({ status: 400, statusText: 'Login expired, start again' })
  }

  const currentUrl = new URL(oidc.redirectUri)
  currentUrl.search = getRequestURL(event).search

  const tokens = await client.authorizationCodeGrant(config, currentUrl, {
    pkceCodeVerifier: attempt.codeVerifier,
    expectedState: attempt.state
  }).catch((error) => {
    console.error('OIDC callback failed', error)
    throw createError({ status: 400, statusText: 'Login failed' })
  })

  const sessionId = await createSession({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    idToken: tokens.id_token,
    expiresAt: Date.now() + (tokens.expires_in ?? 0) * 1000,
  })

  setCookie(event, '__Host-session', sessionId, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/'
  })

  return sendRedirect(event, attempt.returnTo, 302)
})
