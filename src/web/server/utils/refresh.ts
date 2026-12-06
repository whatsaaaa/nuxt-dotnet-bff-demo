import * as client from 'openid-client'

const SLACK = 60_000
const isFresh = (session: SessionData) => session.expiresAt - SLACK > Date.now()

const inFlight = new Map<string, Promise<SessionData | null>>()

export async function sessionWithFreshToken(id: string): Promise<SessionData | null> {
  const session = await getSession(id)

  if (!session || isFresh(session)) return session

  let flight = inFlight.get(id)

  if (!flight) {
    flight = refresh(id).finally(() => inFlight.delete(id))
    inFlight.set(id, flight)
  }

  return flight
}

async function refresh(id: string): Promise<SessionData | null> {
  const session = await getSession(id)

  if (!session || isFresh(session)) return session

  const stillValid = () => session.expiresAt > Date.now()

  if (!session.refreshToken) {
    if (stillValid()) return session

    await removeSession(id)

    return null
  }

  let config
  let tokens
  try {
    config = await oidcConfig(useRuntimeConfig().oidc)
    tokens = await client.refreshTokenGrant(config, session.refreshToken)
  } catch (error: any) {
    if (error?.error === 'invalid_grant') {
      logAuthFailure('Token refresh failed', 'provider refused the refresh token', {
        error: error.error,
        description: error.error_description,
      })
      await removeSession(id)
      return null
    }

    logAuthFailure('Token refresh failed', 'provider unreachable or misconfigured', {
      error: error?.error,
      code: error?.code,
      message: error?.message,
    })

    if (stillValid()) return session

    throw createError({ status: 503, statusText: 'Identity provider unavailable' })
  }

  const renewed: SessionData = {
    ...session,
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? session.refreshToken,
    idToken: tokens.id_token ?? session.idToken,
    expiresAt: Date.now() + (tokens.expires_in ?? 0) * 1000,
  }

  if (!(await updateSession(id, renewed))) {
    if (renewed.refreshToken) {
      await client
        .tokenRevocation(config, renewed.refreshToken, { token_type_hint: 'refresh_token' })
        .catch(() => undefined)
    }
    return null
  }
  return renewed
}
