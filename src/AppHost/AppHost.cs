// The whole demo: PostgreSQL, Redis (the session store), Keycloak (the identity provider),
// the .NET API and the Nuxt app. `aspire run` from the repository root starts it.

// Fixed host ports: Keycloak matches redirect URIs exactly, and the issuer URL in the tokens must
// stay stable. realms/bff-demo-realm.json names the same web port.
const int WebPort = 3000;
const int KeycloakPort = 8080;
const string Realm = "bff-demo";
const string WebClientId = "bff-demo-web";

// WithoutHttpsCertificate is an evaluation API. It keeps Redis and Keycloak on plain TCP and HTTP
// even where a trusted ASP.NET Core developer certificate exists, so their URLs never change.
#pragma warning disable ASPIRECERTIFICATES001

var builder = DistributedApplication.CreateBuilder(args);

var postgres = builder.AddPostgres("postgres");
var appDb = postgres.AddDatabase("appdb");

// Plain TCP on localhost, so the Nuxt server gets a redis:// URL that Nitro storage can use.
var redis = builder.AddRedis("redis")
    .WithoutHttpsCertificate();

// The secret of the Nuxt server's confidential client, for local development only. It is generated
// on each run; the realm import reads it from BFF_DEMO_WEB_CLIENT_SECRET, and the Nuxt app gets the
// same value.
var webClientSecret = builder.AddParameter(
    "web-client-secret",
    new GenerateParameterDefault { MinLength = 32, Special = false },
    secret: true);

// Plain HTTP, so the issuer is http://localhost:8080/realms/bff-demo.
// The realm file lists only its own client scope, and its CreateDefaultClientScopes attribute has
// Keycloak create the built-in ones too, attached to the built-in clients such as account-console.
// A realm file that lists clientScopes without that attribute gets no built-in scopes at all. The
// test user lists the realm's default role, which an import does not grant on its own: the account
// console needs both.
var keycloak = builder.AddKeycloak("keycloak", KeycloakPort)
    .WithoutHttpsCertificate()
    .WithRealmImport("./realms")
    // The login pages' theme, CSS on Keycloak's own (themes/whatsaaaa); the realm file selects it.
    .WithBindMount("./themes/whatsaaaa", "/opt/keycloak/themes/whatsaaaa", isReadOnly: true)
    .WithEnvironment("BFF_DEMO_WEB_CLIENT_SECRET", webClientSecret);

// The API accepts only tokens issued to the Nuxt server's client: Keycloak puts the client id in azp.
// It must stay internal: no WithExternalHttpEndpoints(), only the Nuxt server calls it.
var api = builder.AddDotnetProject("api", "../Api/Api.csproj")
    .WithReference(appDb)
    .WaitFor(appDb)
    .WithEnvironment("Auth__AuthorizedParties__0", WebClientId);

var webUrl = $"http://localhost:{WebPort}";

// The Nuxt server reads these as its private runtime config (nuxt.config.ts declares the keys).
builder.AddJavaScriptApp("web", "../web")
    .WithPnpm()
    .WithHttpEndpoint(port: WebPort, env: "PORT")
    .WithExternalHttpEndpoints()
    .WithReference(api)
    .WithReference(redis)
    .WaitFor(keycloak)
    .WithEnvironment("NUXT_API_BASE_URL", api.GetEndpoint("http"))
    .WithEnvironment("NUXT_REDIS_URL", redis.Resource.UriExpression)
    .WithEnvironment("NUXT_OIDC_ISSUER", ReferenceExpression.Create($"{keycloak.GetEndpoint("http")}/realms/{Realm}"))
    .WithEnvironment("NUXT_OIDC_CLIENT_ID", WebClientId)
    .WithEnvironment("NUXT_OIDC_CLIENT_SECRET", webClientSecret)
    .WithEnvironment("NUXT_OIDC_REDIRECT_URI", $"{webUrl}/auth/callback")
    .WithEnvironment("NUXT_OIDC_POST_LOGOUT_REDIRECT_URI", $"{webUrl}/")
    .WithEnvironment("NUXT_OIDC_SCOPE", "openid profile email");

builder.Build().Run();
