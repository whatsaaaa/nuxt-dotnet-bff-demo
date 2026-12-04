using Asp.Versioning;

var builder = WebApplication.CreateBuilder(args);

builder.AddServiceDefaults();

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

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.MapDefaultEndpoints();

var v1 = app.NewVersionedApi().MapGroup("/v{version:apiVersion}").HasApiVersion(1.0);

v1.MapGet("/hello", () => new Hello("Hello from the .NET API", DateTimeOffset.UtcNow))
    .WithName("GetHello");

app.Run();

record Hello(string Message, DateTimeOffset ServerTime);
