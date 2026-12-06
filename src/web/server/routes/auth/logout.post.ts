import type { H3Event } from 'h3'
import * as client from 'openid-client'

const FAILED = 'Logout incomplete'

function fromThisApp(event: H3Event, appOrigin: string): boolean {
  const site = getRequestHeader(event, 'sec-fetch-site')

  if (site) return site === 'same-origin'

  return getRequestHeader(event, 'origin') === appOrigin
}

export default defineEventHandler(async (event) => {
  const { oidc } = useRuntimeConfig(event)

  if (!fromThisApp(event, new URL(oidc.redirectUri).origin)) {
    throw createError({ status: 403, statusText: 'Cross-site logout refused' })
  }

  const sessionId = getCookie(event, '__Host-session')

  deleteCookie(event, '__Host-session', { secure: true, path: '/' })
  setResponseHeader(event, 'Cache-Control', 'no-store')

  const session = sessionId
    ? await takeSession(sessionId).catch((error) => {
        logAuthFailure(FAILED, 'session store failed', { message: error?.message })
        return null
      })
    : null

  const home = oidc.postLogoutRedirectUri || new URL('/', oidc.redirectUri).href
  const config = await oidcConfig(oidc).catch((error) => {
    logAuthFailure(FAILED, 'discovery failed', { code: error?.code, message: error?.message })
    return null
  })
  const provider = config?.serverMetadata()

  if (config && provider?.revocation_endpoint && session?.refreshToken) {
    await client
      .tokenRevocation(config, session.refreshToken, { token_type_hint: 'refresh_token' })
      .catch((error) => {
        logAuthFailure(FAILED, 'token revocation failed', {
          error: error?.error,
          code: error?.code,
          message: error?.message,
        })
      })
  }

  if (!config || !provider?.end_session_endpoint) {
    return sendRedirect(event, home, 303)
  }

  const url = client.buildEndSessionUrl(config, {
    post_logout_redirect_uri: home,
    ...(session?.idToken ? { id_token_hint: session.idToken } : {}),
  })

  return sendRedirect(event, url.href, 303)
})
