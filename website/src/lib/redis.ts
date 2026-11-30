// Redis client singleton for caching, session revocation, distributed rate limiting, and SSE pub/sub.
// Degrades gracefully to local memory when REDIS_URL is not configured (e.g. local dev without Docker).
import Redis from "ioredis";

type LocalRateEntry = { count: number; resetAt: number };
type LocalCacheEntry = { value: string; expiresAt: number };

const g = globalThis as unknown as {
  __hrmsRedis?: Redis | null;
  __hrmsRedisSub?: Redis | null;
  __hrmsLocalRate?: Map<string, LocalRateEntry>;
  __hrmsLocalCache?: Map<string, LocalCacheEntry>;
  __hrmsLocalRevoked?: Map<string, number>;
};

const localRate = (g.__hrmsLocalRate ??= new Map<string, LocalRateEntry>());
const localCache = (g.__hrmsLocalCache ??= new Map<string, LocalCacheEntry>());
const localRevoked = (g.__hrmsLocalRevoked ??= new Map<string, number>());

function createRedisClient(label: string): Redis | null {
  const url = process.env.REDIS_URL?.trim();
  if (!url) return null;
  const client = new Redis(url, {
    maxRetriesPerRequest: 2,
    enableReadyCheck: true,
    lazyConnect: true,
    retryStrategy(times) {
      if (times > 5) return null;
      return Math.min(times * 250, 2000);
    },
  });
  client.on("error", (err) => {
    console.warn(`[redis:${label}] connection error:`, err.message);
  });
  return client;
}

export function getRedis(): Redis | null {
  if (g.__hrmsRedis === undefined) {
    g.__hrmsRedis = createRedisClient("main");
  }
  return g.__hrmsRedis;
}

export function getRedisSubscriber(): Redis | null {
  if (g.__hrmsRedisSub === undefined) {
    g.__hrmsRedisSub = createRedisClient("sub");
  }
  return g.__hrmsRedisSub;
}

export async function pingRedis(): Promise<{ ok: boolean; configured: boolean; latencyMs?: number; error?: string }> {
  const client = getRedis();
  if (!client) return { ok: false, configured: false, error: "REDIS_URL not configured" };
  const start = Date.now();
  try {
    await client.ping();
    return { ok: true, configured: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, configured: true, error: err instanceof Error ? err.message : "Redis ping failed" };
  }
}

// ── Caching ──────────────────────────────────────────────────────────────────

export async function cacheGet<T>(key: string): Promise<T | null> {
  const client = getRedis();
  if (client) {
    try {
      const raw = await client.get(`hrms:cache:${key}`);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      // fall back to local cache
    }
  }
  const hit = localCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    localCache.delete(key);
    return null;
  }
  return JSON.parse(hit.value) as T;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number): Promise<void> {
  const serialized = JSON.stringify(value);
  const client = getRedis();
  if (client) {
    try {
      await client.set(`hrms:cache:${key}`, serialized, "EX", ttlSeconds);
      return;
    } catch {
      // fall back to local cache
    }
  }
  if (localCache.size > 1000) localCache.clear();
  localCache.set(key, { value: serialized, expiresAt: Date.now() + ttlSeconds * 1000 });
}

export async function cacheDel(key: string): Promise<void> {
  localCache.delete(key);
  const client = getRedis();
  if (client) {
    try {
      await client.del(`hrms:cache:${key}`);
    } catch {
      // ignore
    }
  }
}

// ── Distributed Rate Limiting ────────────────────────────────────────────────

export async function checkRateLimit(
  bucket: string,
  maxAttempts: number,
  windowSeconds: number
): Promise<{ limited: boolean; remaining: number; retryAfterSeconds: number }> {
  const client = getRedis();
  const redisKey = `hrms:rl:${bucket}`;

  if (client) {
    try {
      const count = await client.incr(redisKey);
      if (count === 1) {
        await client.expire(redisKey, windowSeconds);
      }
      const ttl = Math.max(1, await client.ttl(redisKey));
      return {
        limited: count > maxAttempts,
        remaining: Math.max(0, maxAttempts - count),
        retryAfterSeconds: ttl,
      };
    } catch {
      // fall through to bounded local limiter
    }
  }

  const now = Date.now();
  // Prune expired entries to avoid unbounded memory growth
  if (localRate.size > 2000) {
    for (const [k, v] of localRate.entries()) {
      if (now > v.resetAt) localRate.delete(k);
    }
  }
  const entry = localRate.get(bucket);
  if (!entry || now > entry.resetAt) {
    localRate.set(bucket, { count: 1, resetAt: now + windowSeconds * 1000 });
    return { limited: false, remaining: maxAttempts - 1, retryAfterSeconds: windowSeconds };
  }
  entry.count += 1;
  return {
    limited: entry.count > maxAttempts,
    remaining: Math.max(0, maxAttempts - entry.count),
    retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
  };
}

// ── Token / JTI Revocation Denylist ──────────────────────────────────────────

export async function revokeTokenId(jti: string, ttlSeconds: number): Promise<void> {
  if (!jti) return;
  const ttl = Math.max(60, ttlSeconds);
  const client = getRedis();
  if (client) {
    try {
      await client.set(`hrms:revoked:${jti}`, "1", "EX", ttl);
      return;
    } catch {
      // fall back to local denylist
    }
  }
  localRevoked.set(jti, Date.now() + ttl * 1000);
}

export async function isTokenIdRevoked(jti: string | undefined): Promise<boolean> {
  if (!jti) return false;
  const client = getRedis();
  if (client) {
    try {
      const exists = await client.exists(`hrms:revoked:${jti}`);
      return exists === 1;
    } catch {
      // fall back to local denylist
    }
  }
  const exp = localRevoked.get(jti);
  if (!exp) return false;
  if (Date.now() > exp) {
    localRevoked.delete(jti);
    return false;
  }
  return true;
}
