import * as client from 'openid-client'

let cached: Promise<client.Configuration> | undefined

export function oidcConfig(oidc: { issuer: string, clientId: string, clientSecret: string }) {
  cached ??= client.discovery(new URL(oidc.issuer), oidc.clientId, oidc.clientSecret, undefined, {
    execute: [client.allowInsecureRequests]
  }).catch((error) => {
    cached = undefined
    throw error
  })
  return cached
}
