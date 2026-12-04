import * as client from 'openid-client'
import { SessionData, getSession, updateSession } from './session'
import { logAuthFailure } from './log'

const SLACK_MS = 60.000
const isFresh = (session: SessionData) => session.expiresAt - SLACK_MS > Date.now()
const inFlight = new Map<string, Promise<SessionData | null | undefined>>()

export async function sessionWithFreshToken(id: string): Promise<SessionData | null | undefined> {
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

  let tokens
  try {
    const { oidc } = useRuntimeConfig()
    tokens = await client.refreshTokenGrant(await oidcConfig(oidc), session.refreshToken)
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
  await updateSession(id, renewed)
  return renewed
}
