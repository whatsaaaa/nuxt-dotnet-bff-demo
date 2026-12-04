<img src="./.github/assets/readme-header.svg" alt="whatsaaaa" width="100%" />

# nuxt-dotnet-bff-demo

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

Backend-for-Frontend demo: a Nuxt 4 server in front of a .NET API, run with .NET Aspire

This repository is the wiring for a hand-written exercise. Everything runs, but the BFF itself
(login, session, proxy, refresh, CSRF, and the API's token checks) is not written yet: the
[exercise plan](#the-exercise) below is the checklist for writing it.

## The architecture

- The browser holds one HttpOnly session cookie, never a token, and calls only its own origin.
- The Nuxt server (Nitro) is the OAuth client. It runs the authorization code flow with PKCE against
  the identity provider, keeps the tokens server-side in a session store, and attaches the access
  token on the way to the API.
- The identity provider (Keycloak here) issues short-lived JWT access tokens plus rotating refresh
  tokens.
- The .NET API validates every JWT and authorizes every call. PostgreSQL holds application data.
- In production an edge reverse proxy sits in front (TLS, coarse per-IP limits), and the Nuxt
  server, the session store, the API and the database share one private network.

[RFC 10017](https://www.rfc-editor.org/rfc/rfc10017.html) (OAuth 2.0 for Browser-Based
Applications, August 2026) ranks this pattern first of three for security, and calls it the most
complex to operate.

## Run it

You need:

- the .NET 10 SDK
- the Aspire CLI 13.6: `dotnet tool install -g Aspire.Cli --version 13.6.3`
- Node.js 22.22.3, 24.15.0 or 26 and later (what Nuxt 4.7 needs), and pnpm 11
- Docker, or another container runtime Aspire supports

From the repository root:

```sh
aspire run
```

It starts PostgreSQL, Redis, Keycloak, the API and the Nuxt app, and installs the Nuxt app's
packages first. The first `aspire run` creates an ASP.NET Core HTTPS development certificate for
`localhost` and trusts it on your machine (in the keychain on macOS); the dashboard is served over
HTTPS with it. The containers are not persistent: each run starts with an
empty database and a freshly imported realm.

| What | Where |
| --- | --- |
| Aspire dashboard | the login link `aspire run` prints, on `https://localhost:17089` |
| Nuxt app | <http://localhost:3000> |
| Keycloak test user | <http://localhost:8080/realms/bff-demo/account>, the account console of the `bff-demo` realm. User `marko`, password `marko` (Marko Petrović) |
| Keycloak admin console | <http://localhost:8080>, the `master` realm. User `admin`, with the generated password the dashboard shows as the `keycloak-password` parameter. `marko` does not exist there |
| API | <http://localhost:5014/hello>, the one public endpoint; `/openapi/v1.json` in development |

The web and Keycloak ports are fixed, because Keycloak matches redirect URIs exactly and the issuer
URL must stay stable. Both stay on plain HTTP on localhost, as does Redis.

The realm in [`src/AppHost/realms/bff-demo-realm.json`](src/AppHost/realms/bff-demo-realm.json) is
for local development only:

- `bff-demo-web`, the Nuxt server's confidential client: authorization code flow only, PKCE S256
  required, redirect URI `http://localhost:3000/auth/callback`, post-logout redirect URI
  `http://localhost:3000/`. Its secret is generated on each run and handed to both Keycloak and the
  Nuxt app.
- `bff-demo-api`, the API's audience: the `bff-demo-api` client scope, a default scope of
  `bff-demo-web`, puts it in the `aud` of every access token.
- Access tokens live 5 minutes. Refresh tokens rotate: each one works once.

The Nuxt server reads its settings as private runtime config, declared empty in
[`src/web/nuxt.config.ts`](src/web/nuxt.config.ts) and set by the AppHost through `NUXT_*`
environment variables: `apiBaseUrl`, `redis.url`, and `oidc.issuer`, `oidc.clientId`,
`oidc.clientSecret`, `oidc.redirectUri`, `oidc.postLogoutRedirectUri` and `oidc.scope`.

## Layout

| Path | What |
| --- | --- |
| `nuxt-dotnet-bff-demo.slnx` | the .NET solution |
| `aspire.config.json` | points `aspire run` at the AppHost |
| `src/AppHost` | the Aspire AppHost: every resource and how they connect |
| `src/AppHost/realms` | the Keycloak realm import |
| `src/ServiceDefaults` | Aspire's service defaults: telemetry, health checks, service discovery |
| `src/Api` | the ASP.NET Core minimal API, with the `appdb` PostgreSQL connection |
| `src/web` | the Nuxt 4 app, server-rendered |

## The exercise

Write the BFF by hand, stage by stage. Each item is a step or a point to get right.

### 1. Login and callback

The Nuxt server is the OAuth client, using [`openid-client`](https://github.com/panva/openid-client),
with one discovery call per process.

- [ ] `GET /auth/login`: keep `returnTo` only if it is a same-origin path, else use `/`.
- [ ] Generate a PKCE verifier and a `state`. Store both with `returnTo` under a random attempt id
      for ten minutes.
- [ ] Put that id in a `__Host-login` cookie: HttpOnly, Secure, `SameSite=Lax`.
- [ ] Redirect to the authorization endpoint with the registered `redirect_uri`, the scopes, `state`
      and the S256 challenge.
- [ ] `GET /auth/callback`: load the attempt by the cookie, then delete both, so it is single use.
- [ ] Exchange the code with the client secret and the verifier. The library rejects a `state`
      mismatch.
- [ ] Create the session under a new random id with the tokens and the access token's expiry, set
      the session cookie, and redirect to `returnTo`.
- [ ] The login cookie needs Lax: Strict withholds it on the redirect back from the provider.
- [ ] Never reuse a pre-login session id (session fixation).
- [ ] Behind a reverse proxy, build the callback URL from the configured public redirect URI, not
      from the internal request URL.
- [ ] Request `offline_access` only if the provider needs it for a refresh token.
- [ ] On a failed callback, log the provider's error and show a fixed message. Never echo
      `error_description`.
- [ ] Give the session the refresh token's maximum lifetime.

### 2. Session store

The cookie holds an id; the tokens stay server-side.

- [ ] Keep the tokens in Redis through Nitro's storage layer, keyed by session id.
- [ ] The `__Host-session` cookie: HttpOnly, Secure, no `Domain`, `SameSite=Lax`.
- [ ] Do not seal the tokens into the cookie (as nuxt-auth-utils or Nuxt 4.6's `useSession` do): the
      cookie limit is 4096 bytes, a refresh during SSR writes a `Set-Cookie` that Nuxt does not pass
      back to the browser, and parallel requests race to rewrite the cookie. With a server-side
      store the cookie never changes after login, and logout is one delete.
- [ ] If you use [nuxt-auth-utils](https://github.com/Atinux/nuxt-auth-utils) to manage the cookie,
      put only the session id in its server-only `secure` field.
- [ ] Logout: delete the session, clear the cookie, then send the browser to the provider's
      end-session endpoint.

### 3. Proxy

- [ ] One catch-all route, `server/api/[...path].ts`, calling `proxyRequest`. `routeRules.proxy` is
      static config and cannot attach a per-user token.
- [ ] Drop the browser's `Cookie` and `Authorization` headers.
- [ ] Set `Authorization: Bearer …` from the session, plus the client IP and a trace id.
- [ ] Allowlist path prefixes, so that `/api/**` cannot reach internal endpoints.
- [ ] Take the upstream host from runtime config only.
- [ ] Keep bodies streaming: never `readBody()` before proxying. Check request streaming in the
      installed h3 version.

### 4. Refresh

- [ ] Refresh before forwarding, single-flight: check `exp` with about a minute of slack, refresh at
      the token endpoint under a per-session lock, then proxy.
- [ ] The lock is an in-process promise on one instance, and a Redis lock on several.
- [ ] Retry-on-401 is a fallback only.
- [ ] The provider rotates refresh tokens, so a lost race shows up as a dead refresh token.

### 5. CSRF and SSR

- [ ] Require a custom header on every `/api/**` call and check it in a Nitro middleware. SameSite
      alone is not enough when a hostile app can sit on a sibling subdomain.
- [ ] Use Lax where RFC 10017 prefers Strict: with SSR, Strict renders every arrival from an
      external link as logged out.
- [ ] During SSR the session cookie reaches the proxy route only through `useFetch` or
      `useRequestFetch`; a bare `$fetch` does not forward it.
- [ ] Build one `$api` wrapper on `useRequestFetch` that also adds the CSRF header, and use no raw
      `$fetch` for API calls.

### 6. The API trusts nothing

- [ ] Validate every JWT against the identity provider's issuer, audience and signing keys, with
      RFC 8725's checks, the algorithm included.
- [ ] Authorize every endpoint as if the proxy did not exist.
- [ ] Listen on the private network only, with CORS off.
- [ ] Handle forwarded headers.
- [ ] Partition ASP.NET Core's rate limiter by user identity: the API sees one client IP (the Nuxt
      server), and its counters live in memory per instance.

### 7. Later, as it grows

- [ ] An edge reverse proxy with per-IP limits.
- [ ] Per-IP limits on the Nuxt login and callback routes. nuxt-security's default global limiter
      (150 requests per 5 minutes per IP, in memory) will trip once all API traffic flows through
      `/api/**`.
- [ ] Cache anonymous GETs in Nitro, and never per-user responses under a shared key.
- [ ] A second Nuxt instance: the Redis refresh lock and a shared session store.
- [ ] WebSockets and SignalR do not pass through `proxyRequest`: they need a crossws proxy whose
      upgrade hook checks the session cookie.
- [ ] Nuxt 5 moves to Nitro v3 and h3 v2: server code written against `nuxt/server` (4.6 and later)
      needs less rewriting.

### Where the pattern is weaker than it looks

- Hiding the API protects nothing unless the network boundary and the API's own auth hold.
- HttpOnly ends token theft, not XSS: an injected script still rides the live session.
- The session store, the refresh locking and CSRF are the most security-sensitive code in the
  system.

## Sources

- [RFC 10017: OAuth 2.0 for Browser-Based Applications](https://www.rfc-editor.org/rfc/rfc10017.html)
- [RFC 9700: Best Current Practice for OAuth 2.0 Security](https://datatracker.ietf.org/doc/rfc9700/)
- [RFC 7636: Proof Key for Code Exchange (PKCE)](https://datatracker.ietf.org/doc/rfc7636/)
- [RFC 8725: JSON Web Token Best Current Practices](https://datatracker.ietf.org/doc/rfc8725/)
- [openid-client](https://github.com/panva/openid-client)
- [Nuxt: data fetching](https://nuxt.com/docs/4.x/getting-started/data-fetching)
- [Nuxt: the server directory](https://nuxt.com/docs/4.x/directory-structure/server)
- [h3 proxy utilities](https://unpkg.com/h3@2.0.1-rc.26/dist/docs/1.utils/5.proxy.md)
- [nuxt-auth-utils](https://github.com/Atinux/nuxt-auth-utils)
- [ASP.NET Core rate limiting](https://learn.microsoft.com/en-us/aspnet/core/performance/rate-limit)
- [crossws proxy](https://h3-crossws.pages.dev/guide/proxy)

## License

[MIT](./LICENSE)
