import * as client from 'openid-client'
import { oidcConfig } from '~~/server/utils/oidc'
import { saveLoginAttempt } from '~~/server/utils/session'

function safeReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return '/'
  const base = 'https://localhost:3000'

  try {
    const url = new URL(value, base)
    const path = url.pathname + url.search + url.hash
    return url.origin === base && new URL(path, base).origin === base ? path : '/'
  } catch {
    return '/'
  }
}

export default defineEventHandler(async (event) => {
  const { oidc } = useRuntimeConfig(event)
  const config = await oidcConfig(oidc)?.catch((err) => {
    console.log('Error: ', err)
    throw createError({ status: 503, statusText: 'Identity provider unavailable' })
  })

  if (config == undefined) throw createError({ status: 503, statusText: 'Identity config not found' })

  // PKCE verifier
  const codeVerifier = client.randomPKCECodeVerifier()
  const state = client.randomState()
  const attemptId = crypto.randomUUID()

  await saveLoginAttempt(attemptId, {
    codeVerifier,
    state,
    returnTo: safeReturnTo(getQuery(event).returnTo)
  })

  setCookie(event, '__Host-login', attemptId, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600
  })

  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: oidc.redirectUri,
    scope: oidc.scope,
    code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
    code_challenge_method: 'S256', // RFC 7636, section 4.2
    state,
  })

  setResponseHeader(event, 'Cache-Control', 'no-store')
  return sendRedirect(event, url.href, 302)
})
