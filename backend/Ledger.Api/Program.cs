using System.Text.Json;
using Ledger;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.EntityFrameworkCore;
using StackExchange.Redis;

var builder = WebApplication.CreateBuilder(args);
if (Environment.GetEnvironmentVariable("ASPNETCORE_URLS") is null)
    builder.WebHost.UseUrls("http://localhost:8080");

var pg = Environment.GetEnvironmentVariable("POSTGRES_CONNECTION")
         ?? "Host=localhost;Port=5432;Database=ledger;Username=postgres;Password=postgres";
var redisCs = Environment.GetEnvironmentVariable("REDIS_CONNECTION") ?? "localhost:6379";

builder.Services.AddDbContext<AppDb>(o => o.UseNpgsql(pg));
var ro = ConfigurationOptions.Parse(redisCs);
ro.AbortOnConnectFail = false; ro.ConnectTimeout = 1500; ro.AsyncTimeout = 1500;
builder.Services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(ro));
builder.Services.AddSingleton<Cache>();
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));

var app = builder.Build();

app.UseExceptionHandler(h => h.Run(async ctx =>
{
    var ex = ctx.Features.Get<IExceptionHandlerFeature>()?.Error;
    var (status, msg) = ex switch
    {
        ApiException a => (a.Status, a.Message),
        BadHttpRequestException or JsonException => (400, "ইনপুট ঠিক নেই। সব ঘর ঠিকমতো পূরণ করুন (টাকা পূর্ণ সংখ্যায় হবে)।"),
        _ => (500, "সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।")
    };
    if (status == 500) ctx.RequestServices.GetRequiredService<ILogger<Program>>().LogError(ex, "Unhandled");
    ctx.Response.Headers["Access-Control-Allow-Origin"] = "*";
    ctx.Response.StatusCode = status;
    await ctx.Response.WriteAsJsonAsync(new { message = msg });
}));
app.UseCors();

using (var scope = app.Services.CreateScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDb>();
    for (var i = 1; ; i++)
    {
        try { await db.Database.EnsureCreatedAsync(); break; }
        catch (Exception) when (i < 30) { await Task.Delay(1000); } // wait for Postgres to come up
    }
}

app.MapApi();
app.Run();
