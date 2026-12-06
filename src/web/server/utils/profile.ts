import * as client from 'openid-client'
import { SessionUser } from '~~/shared/types/auth'

const PROFILE_CLAIMS = ['name', 'preferred_username', 'email'] as const

type Tokens = client.TokenEndpointResponse & client.TokenEndpointResponseHelpers

function pickProfile(
  claims: Record<string, unknown>,
  into: SessionUser,
  names: readonly (typeof PROFILE_CLAIMS)[number][]
) {
  for (const name of names) {
    const value = claims[name]

    if (typeof value === 'string' && value) into[name] = value
  }
}

export async function userProfile(config: client.Configuration, tokens: Tokens): Promise<SessionUser> {
  const claims = tokens.claims()

  if (!claims) throw new Error('The token response has no ID token')

  const user: SessionUser = { sub: claims.sub }

  pickProfile(claims, user, PROFILE_CLAIMS)

  const missing = PROFILE_CLAIMS.filter((name) => user[name] === undefined)

  if (missing.length === 0 || !config.serverMetadata().userinfo_endpoint) return user

  try {
    const info = await client.fetchUserInfo(config, tokens.access_token, claims.sub)

    pickProfile(info, user, missing)
  } catch (error: any) {
    logAuthFailure('UserInfo failed', 'kept the ID token claims', {
      missing: missing.join(' '),
      error: error?.error,
      code: error?.code,
      message: error?.message
    })
  }

  return user
}
