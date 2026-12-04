import * as client from 'openid-client'
import { takeSession } from '~~/server/utils/session'

export default defineEventHandler(async (event) => {
  const { oidc } = useRuntimeConfig()

  const site = getRequestHeader(event, 'sec-fetch-site')

  if (site && site !== 'same-origin') {
    throw createError({ status: 403, statusText: 'Cross-site logout refused' })
  }

  const sessionId = getCookie(event, '__Host-session')
  const session = sessionId ? await takeSession(sessionId) : null

  deleteCookie(event, '__Host-session', { secure: true, path: '/' })
  setResponseHeader(event, 'Cache-Control', 'no-store')

  const home = new URL('/', oidc.redirectUri).href
  const config = await oidcConfig(oidc).catch(() => null)
  const provider = config?.serverMetadata()

  if (config && provider?.revocation_endpoint && session?.refreshToken) {
    await client.tokenRevocation(config, session.refreshToken, { token_type_hint: 'refresh_token' }).catch((error) => {
      console.error('Token revocation failed', error)
    })
  }

  if (!config || !provider?.end_session_endpoint) {
    return sendRedirect(event, home, 303)
  }

  const url = client.buildEndSessionUrl(config, {
    post_logout_redirect_uri: home,
    ...(session?.idToken ? { id_token_hint: session.idToken } : {})
  })

  return sendRedirect(event, url.href, 303)
})
