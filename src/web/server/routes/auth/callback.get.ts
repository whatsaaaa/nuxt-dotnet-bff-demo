import * as client from 'openid-client'
import { userProfile } from '~~/server/utils/profile'

const FAILED = 'OIDC callback failed'

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store')

  try {
    const { oidc, sessionMaxAge } = useRuntimeConfig(event)
    const config = await oidcConfig(oidc).catch((error) => {
      logAuthFailure(FAILED, 'discovery failed', { code: error?.code, message: error?.message })
      throw createError({ status: 503, statusText: 'Identity provider unavailable' })
    })

    const attemptId = getCookie(event, '__Host-login')
    const attempt = attemptId ? await takeLoginAttempt(attemptId) : null
    deleteCookie(event, '__Host-login', { secure: true, path: '/' })

    const query = getQuery(event)

    if (query.error !== undefined) {
      logAuthFailure(FAILED, 'provider returned an error', {
        error: query.error,
        description: query.error_description,
        attempt: attempt ? 'found' : 'missing',
      })
      throw createError({ status: 400, statusText: 'Login failed' })
    }

    if (!attempt) {
      logAuthFailure(FAILED, 'no valid login attempt')
      throw createError({ status: 400, statusText: 'Login expired, start again' })
    }

    const currentUrl = new URL(oidc.redirectUri)
    currentUrl.search = getRequestURL(event).search

    const tokens = await client
      .authorizationCodeGrant(config, currentUrl, {
        pkceCodeVerifier: attempt.codeVerifier,
        expectedState: attempt.state,
        idTokenExpected: true
      })
      .catch((error) => {
        logAuthFailure(FAILED, 'code exchange failed', {
          error: error?.error,
          description: error?.error_description,
          code: error?.code,
          message: error?.message,
          // openid-client wraps the real reason (such as a state mismatch) as its cause.
          cause: error?.cause?.message,
          causeCode: error?.cause?.code,
        })
        throw createError({ status: 400, statusText: 'Login failed' })
      })

    const user = await userProfile(config, tokens)

    const previousId = getCookie(event, '__Host-session')

    if (previousId) await removeSession(previousId)

    const sessionId = await createSession({
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      idToken: tokens.id_token,
      expiresAt: Date.now() + (tokens.expires_in ?? 0) * 1000,
      user
    }, sessionMaxAge)

    setCookie(event, '__Host-session', sessionId, {
      httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: sessionMaxAge,
    })

    return await sendRedirect(event, attempt.returnTo, 302)
  } catch (error: any) {
    if (isError(error)) throw error

    logAuthFailure(FAILED, 'unexpected error', { name: error?.name, code: error?.code, message: error?.message })

    throw createError({ status: 500, statusText: 'Login failed' })
  }
})
