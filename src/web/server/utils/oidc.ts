import * as client from 'openid-client'

let cached: Promise<client.Configuration> | undefined

export function oidcConfig(oidc: { issuer: string, clientId: string, clientSecret: string }) {
  cached ??= discover(oidc).catch((error) => {
    cached = undefined
    throw error
  })
  return cached
}

async function discover(oidc: { issuer: string, clientId: string, clientSecret: string }) {
  const issuer = new URL(oidc.issuer)
  const options = import.meta.dev && issuer.protocol === 'http:'
    ? { execute: [client.allowInsecureRequests] }
    : undefined

  return client.discovery(issuer, oidc.clientId, oidc.clientSecret, undefined, options)
}
