// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  ssr: true,
  // Private runtime config: server-side only, never sent to the browser. The AppHost sets each key
  // through its NUXT_* environment variable, such as NUXT_OIDC_CLIENT_SECRET for oidc.clientSecret.
  runtimeConfig: {
    apiBaseUrl: '',
    redis: {
      url: '',
    },
    oidc: {
      issuer: '',
      clientId: '',
      clientSecret: '',
      redirectUri: '',
      postLogoutRedirectUri: '',
      scope: '',
    },
    sessionMaxAge: 36000,
    trustedProxyHops: 0,
    authRateLimit: { requests: 30, windowSeconds: 60 }
  },
})
