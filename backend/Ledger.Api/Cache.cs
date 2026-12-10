using System.Text.Json;
using StackExchange.Redis;
namespace Ledger;


public class Cache(IConnectionMultiplexer redis, ILogger<Cache> log)
{
    static readonly TimeSpan Ttl = TimeSpan.FromSeconds(60);

    public async Task<T> Remember<T>(string key, Func<Task<T>> load)
    {
        try
        {
            var v = await redis.GetDatabase().StringGetAsync(key);
            if (v.HasValue && JsonSerializer.Deserialize<T>((string)v!) is { } hit) return hit;
        }
        catch (Exception e) { log.LogWarning(e, "Redis read failed for {Key}", key); }

        var data = await load();
        try { await redis.GetDatabase().StringSetAsync(key, JsonSerializer.Serialize(data), Ttl); }
        catch (Exception e) { log.LogWarning(e, "Redis write failed for {Key}", key); }
        return data;
    }

    public async Task Drop(string key)
    {
        try { await redis.GetDatabase().KeyDeleteAsync(key); }
        catch (Exception e) { log.LogWarning(e, "Redis delete failed for {Key}", key); }
    }
}
