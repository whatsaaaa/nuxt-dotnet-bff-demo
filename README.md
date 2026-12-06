<img src="./.github/assets/readme-header.svg" alt="whatsaaaa" width="100%" />

# nuxt-dotnet-bff-demo

[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

Backend-for-Frontend demo: a Nuxt 4 server in front of a .NET API, run with .NET Aspire

This repository is a hand-written exercise. The BFF is written through stage 6 of the
[exercise plan](#the-exercise) below: login, session, proxy, refresh, CSRF, and the API's token
checks. The frontend auth state (stage 7) and the later stages are still to do.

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

- the .NET 11 SDK
- the Aspire CLI 17.0: `dotnet tool install -g Aspire.Cli --version 17.0.1`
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
| API | <http://localhost:5014>, on loopback, for the Nuxt server. `/v1/hello` and `/openapi/v1.json` (development only) need a token; only `/health` is anonymous |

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
| `src/AppHost/themes/whatsaaaa` | the Keycloak theme the login pages use: Keycloak's own pages in the Whatsaaaa design system, CSS only |
| `src/ServiceDefaults` | Aspire's service defaults: telemetry, health checks, service discovery |
| `src/Api` | the ASP.NET Core minimal API, with the `appdb` PostgreSQL connection |
| `src/web` | the Nuxt 4 app, server-rendered |

## The exercise

Write the BFF by hand, stage by stage. Each item is a step or a point to get right.

### 1. Login and callback

The Nuxt server is the OAuth client, using [`openid-client`](https://github.com/panva/openid-client),
with one discovery call per process.

- [X] `GET /auth/login`: keep `returnTo` only if it is a same-origin path, else use `/`.
- [X] Generate a PKCE verifier and a `state`. Store both with `returnTo` under a random attempt id
      for ten minutes.
- [X] Put that id in a `__Host-login` cookie: HttpOnly, Secure, `SameSite=Lax`.
- [X] Redirect to the authorization endpoint with the registered `redirect_uri`, the scopes, `state`
      and the S256 challenge.
- [X] `GET /auth/callback`: load the attempt by the cookie, then delete both, so it is single use.
- [X] Exchange the code with the client secret and the verifier. The library rejects a `state`
      mismatch.
- [X] Create the session under a new random id with the tokens and the access token's expiry, set
      the session cookie, and redirect to `returnTo`.
- [X] The login cookie needs Lax: Strict withholds it on the redirect back from the provider.
- [X] Never reuse a pre-login session id (session fixation).
- [X] Behind a reverse proxy, build the callback URL from the configured public redirect URI, not
      from the internal request URL.
- [X] Request `offline_access` only if the provider needs it for a refresh token.
- [X] On a failed callback, log the provider's error and show a fixed message. Never echo
      `error_description`.
- [X] Give the session the refresh token's maximum lifetime.

### 2. Session store

The cookie holds an id; the tokens stay server-side.

- [X] Keep the tokens in Redis through Nitro's storage layer, keyed by session id.
- [X] The `__Host-session` cookie: HttpOnly, Secure, no `Domain`, `SameSite=Lax`.
- [X] Do not seal the tokens into the cookie (as nuxt-auth-utils or Nuxt 4.6's `useSession` do): the
      cookie limit is 4096 bytes, a refresh during SSR writes a `Set-Cookie` that Nuxt does not pass
      back to the browser, and parallel requests race to rewrite the cookie. With a server-side
      store the cookie never changes after login, and logout is one delete.
- [X] If you use [nuxt-auth-utils](https://github.com/Atinux/nuxt-auth-utils) to manage the cookie,
      put only the session id in its server-only `secure` field.
- [X] Logout: delete the session, clear the cookie, then send the browser to the provider's
      end-session endpoint.

### 3. Proxy

- [X] One catch-all route, `server/api/[...].ts`, that fetches the API and hands the response to
      h3's `sendProxy`. `routeRules.proxy` is static config and cannot attach a per-user token.
- [X] Drop the browser's `Cookie` and `Authorization` headers.
- [X] Set `Authorization: Bearer …` from the session, plus the client IP and a trace id.
- [X] Allowlist path prefixes, so that `/api/**` cannot reach internal endpoints.
- [X] Take the upstream host from runtime config only.
- [X] Keep bodies streaming: never `readBody()` before proxying. Check request streaming in the
      installed h3 version.

### 4. Refresh

- [X] Refresh before forwarding, single-flight: check `exp` with about a minute of slack, refresh at
      the token endpoint under a per-session lock, then proxy.
- [X] The lock is an in-process promise on one instance, and a Redis lock on several.
- [X] Retry-on-401 is a fallback only.
- [X] The provider rotates refresh tokens, so a lost race shows up as a dead refresh token.

### 5. CSRF and SSR

- [X] Require a custom header on every `/api/**` call and check it in a Nitro middleware. SameSite
      alone is not enough when a hostile app can sit on a sibling subdomain.
- [X] Use Lax where RFC 10017 prefers Strict: with SSR, Strict renders every arrival from an
      external link as logged out.
- [X] During SSR the session cookie reaches the proxy route only through `useFetch` or
      `useRequestFetch`; a bare `$fetch` does not forward it.
- [X] Build one `$api` wrapper, a `$fetch.create` in `app/plugins/api.ts`, that adds the CSRF
      header and during SSR forwards the page request's cookie, `Accept-Language` and client
      address. Use no raw `$fetch` for API calls.

### 6. The API trusts nothing

- [X] Validate every JWT against the identity provider's issuer, audience and signing keys, with
      RFC 8725's checks, the algorithm included.
- [X] Authorize every endpoint as if the proxy did not exist.
- [X] Listen on the private network only, with CORS off. In development Aspire binds the API to
      loopback. The `api` resource has no external HTTP endpoint, so an Aspire publish keeps it
      internal too. Any other deployment must put it on an internal network. CORS is off: the API
      registers no CORS policy.
- [X] Handle forwarded headers.
- [X] Partition ASP.NET Core's rate limiter by user identity: the API sees one client IP (the Nuxt
      server), and its counters live in memory per instance.

### 7. Frontend auth state

The browser never decides who is signed in; it asks the Nuxt server.

- [ ] At login, keep a small user profile in the session from the ID token's claims (`sub`, `name`,
      `preferred_username`, `email`), never the tokens. openid-client's `tokens.claims()` returns
      them, already validated during the code exchange.
- [ ] Call the UserInfo endpoint only for claims the ID token lacks
      ([RFC 10017 section 6.1.2.4](https://www.rfc-editor.org/rfc/rfc10017.html#section-6.1.2.4)).
- [ ] Expose one "check session" endpoint, such as `GET /auth/me`, that returns that profile and
      when the session ends ([RFC 10017 section 6.1.1](https://www.rfc-editor.org/rfc/rfc10017.html#section-6.1.1),
      steps B and I, and [section 6.1.2.1](https://www.rfc-editor.org/rfc/rfc10017.html#section-6.1.2.1)).
      Duende BFF's `/bff/user` and nuxt-auth-utils' `useUserSession()` follow the same pattern.
- [ ] For a visitor without a session, return `{ user: null }` with status 200, not 401: if your
      `$api` wrapper turns a 401 into a login redirect, a 401 here bounces every anonymous visitor
      to the identity provider. Duende has the same switch, `AnonymousSessionResponse.Response200`.
- [ ] `GET /auth/me` reads the session without refreshing tokens, sends `Cache-Control: no-store`,
      never returns tokens, and can require the same CSRF header as `/api/**`, as Duende's user
      endpoint does.
- [ ] A `useAuth()` composable over `useState`, filled once during SSR through a fetch that forwards
      the cookie: the client hydrates already knowing, and a signed-in user never sees a flash of
      "Sign in". It exposes `user`, a computed `loggedIn` and `refresh()`.
- [ ] Sign in and sign out stay full navigations, a link to `/auth/login?returnTo=...` and the
      logout form POST, so each ends in a page load that resets the state.
- [ ] A route middleware sends signed-out users on protected pages to `/auth/login?returnTo=...`.
- [ ] The state is a UI hint, never a security decision: hiding a button or showing by role protects
      nothing, the proxy's 401 and the API's checks do. No user in localStorage or a persisted
      store, and no token decoding in the browser.
- [ ] Keep it fresh: the next API call's 401 is the backstop, and re-check `/auth/me` when the tab
      becomes visible again.

### 8. Later, as it grows

- [ ] An edge reverse proxy with per-IP limits.
- [ ] Per-IP limits on the Nuxt login and callback routes. nuxt-security's default global limiter
      (150 requests per 5 minutes per IP, in memory) will trip once all API traffic flows through
      `/api/**`.
- [ ] Cache anonymous GETs in Nitro, and never per-user responses under a shared key.
- [ ] A second Nuxt instance: the session store and the refresh lock already live in Redis, but the
      single-use login attempt and the no-write-after-logout rule are still in-process claims.
- [ ] WebSockets and SignalR do not pass through `proxyRequest`: they need a crossws proxy whose
      upgrade hook checks the session cookie.
- [ ] Nuxt 5 moves to Nitro v3 and h3 v2: server code written against `nuxt/server` (4.6 and later)
      needs less rewriting.
- [ ] OpenID Connect Back-Channel Logout, so a sign-out at the identity provider deletes the
      server-side session.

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
- [Duende BFF: the user endpoint](https://docs.duendesoftware.com/bff/fundamentals/session/management/user/)
- [Duende BFF: back-channel logout](https://docs.duendesoftware.com/bff/fundamentals/session/management/back-channel-logout/)
- [OpenID Connect Core 1.0: standard claims and UserInfo](https://openid.net/specs/openid-connect-core-1_0.html#StandardClaims)
- [OpenID Connect Back-Channel Logout 1.0](https://openid.net/specs/openid-connect-backchannel-1_0.html)
- [Nuxt: `useState`](https://nuxt.com/docs/4.x/api/composables/use-state)
- [Nuxt: `useRequestFetch`](https://nuxt.com/docs/4.x/api/composables/use-request-fetch)

## License

[MIT](./LICENSE)
