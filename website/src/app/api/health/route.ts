// Healthcheck endpoint for Docker, Swarm, Nginx, and uptime monitors.
// Verifies core dependencies (PostgreSQL, Redis, MinIO) and optional OpenSearch.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { pingRedis } from "@/lib/redis";
import { pingStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

async function pingOpenSearch(): Promise<{ ok: boolean; configured: boolean; error?: string }> {
  const url = process.env.OPENSEARCH_URL?.trim();
  if (!url) return { ok: false, configured: false, error: "OPENSEARCH_URL not configured" };
  try {
    const headers: Record<string, string> = {};
    if (process.env.OPENSEARCH_USERNAME && process.env.OPENSEARCH_PASSWORD) {
      const creds = Buffer.from(
        `${process.env.OPENSEARCH_USERNAME}:${process.env.OPENSEARCH_PASSWORD}`
      ).toString("base64");
      headers.Authorization = `Basic ${creds}`;
    }
    const res = await fetch(`${url.replace(/\/+$/, "")}/_cluster/health`, {
      headers,
      signal: AbortSignal.timeout(3000),
    });
    return { ok: res.ok, configured: true, error: res.ok ? undefined : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, configured: true, error: err instanceof Error ? err.message : "OpenSearch unreachable" };
  }
}

export async function GET() {
  const start = Date.now();

  let dbStatus: { ok: boolean; latencyMs?: number; error?: string };
  try {
    const dbStart = Date.now();
    await db.$queryRaw`SELECT 1`;
    dbStatus = { ok: true, latencyMs: Date.now() - dbStart };
  } catch (err) {
    dbStatus = { ok: false, error: err instanceof Error ? err.message : "Database unreachable" };
  }

  const [redisStatus, storageStatus, searchStatus] = await Promise.all([
    pingRedis(),
    pingStorage(),
    pingOpenSearch(),
  ]);

  const healthy = dbStatus.ok;
  const degraded =
    healthy &&
    ((redisStatus.configured && !redisStatus.ok) ||
      (storageStatus.configured && !storageStatus.ok) ||
      (searchStatus.configured && !searchStatus.ok));

  return NextResponse.json(
    {
      status: !healthy ? "unhealthy" : degraded ? "degraded" : "ok",
      uptimeSeconds: Math.round(process.uptime()),
      latencyMs: Date.now() - start,
      services: {
        database: dbStatus,
        redis: redisStatus,
        storage: storageStatus,
        opensearch: searchStatus,
      },
    },
    { status: healthy ? 200 : 503 }
  );
}
