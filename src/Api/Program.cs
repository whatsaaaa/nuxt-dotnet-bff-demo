using System.Globalization;
using System.Net;
using System.Security.Claims;
using System.Threading.RateLimiting;
using Asp.Versioning;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.HttpOverrides;

var builder = WebApplication.CreateBuilder(args);
var config = builder.Configuration;

string Required(string key) => config[key] ?? throw new InvalidOperationException($"{key} is not configured");

builder.AddServiceDefaults();

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority = Required("Auth:Authority");
        options.Audience = Required("Auth:Audience");
        options.MapInboundClaims = false;
        options.TokenValidationParameters.ValidAlgorithms = new[] { "RS256" };
        options.TokenValidationParameters.ClockSkew = TimeSpan.FromSeconds(30);
        options.RequireHttpsMetadata = !builder.Environment.IsDevelopment();
    });

var authorizedParties = config.GetSection("Auth:AuthorizedParties").Get<string[]>()
    ?? throw new InvalidOperationException("Auth:AuthorizedParties is not configured");

builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(
        new AuthorizationPolicyBuilder()
            .RequireAuthenticatedUser()
            .RequireClaim("sub")
            .RequireClaim("azp", authorizedParties)
            .Build());

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor;
    options.ForwardLimit = config.GetValue("Proxies:ForwardLimit", 1);

    foreach (var address in config.GetSection("Proxies:Known").Get<string[]>() ?? Array.Empty<string>())
    {
        options.KnownProxies.Add(IPAddress.Parse(address));
    }
});

var permitLimit = config.GetValue("RateLimit:PermitLimit", 300);
var windowSeconds = config.GetValue("RateLimit:WindowSeconds", 60);

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
    {
        var subject = context.User.FindFirst("sub")?.Value;

        if (subject is null)
        {
            return RateLimitPartition.GetNoLimiter("anonymous");
        }

        return RateLimitPartition.GetFixedWindowLimiter(subject, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permitLimit,
            Window = TimeSpan.FromSeconds(windowSeconds)
        });
    });
    options.OnRejected = (context, _) =>
    {
        if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        {
            context.HttpContext.Response.Headers.RetryAfter = ((long)Math.Ceiling(retryAfter.TotalSeconds)).ToString(NumberFormatInfo.InvariantInfo);
        }
        return ValueTask.CompletedTask;
    };
});

builder.Services.AddHealthChecks();

// The application database: an NpgsqlDataSource from the "appdb" connection string the AppHost
// passes, with its health check and telemetry.
builder.AddNpgsqlDataSource("appdb");

builder.Services.AddApiVersioning(options =>
{
    options.ReportApiVersions = true;
    options.ApiVersionReader = new UrlSegmentApiVersionReader();
});

// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();

var app = builder.Build();

app.UseForwardedHeaders();
app.UseAuthentication();
app.UseRateLimiter();
app.UseAuthorization();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapDefaultEndpoints();

app.MapHealthChecks("/health").AllowAnonymous();

var v1 = app.NewVersionedApi().MapGroup("/v{version:apiVersion}").HasApiVersion(1.0);

v1.MapGet("/hello", (ClaimsPrincipal user) => Results.Ok(new
{
    subject = user.FindFirst("sub")?.Value
})).WithName("GetHello");

app.Run();
