import * as client from 'openid-client'

const SLACK = 60_000
const isFresh = (session: SessionData) => session.expiresAt - SLACK > Date.now()

// Longer than openid-client's 30 s request timeout, so the lock does not expire while its owner
// still waits on the token endpoint.
const LOCK_TTL = 35_000
const LOCK_POLL = 100

// One refresh per session in this process: concurrent requests share one promise.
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

// One refresh per session across instances: the instance that takes the Redis lock refreshes, and
// the others wait for it and read the session it wrote. They must not refresh themselves: the
// provider rotates refresh tokens, so a second refresh would send a dead one.
async function refresh(id: string): Promise<SessionData | null> {
  const deadline = Date.now() + LOCK_TTL

  for (;;) {
    const session = await getSession(id)

    if (!session || isFresh(session)) return session

    const release = await tryRedisLock(`lock:refresh:${id}`, LOCK_TTL)

    if (release) {
      try {
        return await refreshHoldingLock(id)
      } finally {
        await release().catch((error) => {
          logAuthFailure('Token refresh', 'lock release failed, it expires on its own', { message: error?.message })
        })
      }
    }

    if (Date.now() > deadline) {
      if (session.expiresAt > Date.now()) return session

      throw createError({ status: 503, statusText: 'Identity provider unavailable' })
    }

    await new Promise((resolve) => setTimeout(resolve, LOCK_POLL))
  }
}

async function refreshHoldingLock(id: string): Promise<SessionData | null> {
  // Read again under the lock: another instance may have refreshed since the last read.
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
