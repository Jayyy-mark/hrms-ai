#!/usr/bin/env node
/**
 * Cross-platform HRMS System CLI (Ubuntu native Docker & Windows WSL2 Docker).
 * Zero external dependencies — works directly with Node.js >= 18 or Bun.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");

const args = process.argv.slice(2);
const command = args[0] || "help";
const forceFlag = args.includes("--force");
const allProfiles = args.includes("--all");
const targetIdx = args.indexOf("--target");
const explicitTarget = targetIdx !== -1 ? args[targetIdx + 1] : null;
const target = explicitTarget || (process.platform === "win32" ? "wsl" : "ubuntu");

function randHex(bytes = 24) {
  return crypto.randomBytes(bytes).toString("hex");
}

function randStrongPassword() {
  // Guaranteed uppercase, lowercase, digit, symbol (satisfies OpenSearch & PostgreSQL policies)
  return `Hr!${crypto.randomBytes(12).toString("base64url")}9A`;
}

function parseEnv(content) {
  const map = new Map();
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^"(.*)"$/, "$1");
    map.set(key, val);
  }
  return map;
}

function isPlaceholder(val) {
  if (!val) return true;
  const lower = val.toLowerCase();
  return (
    lower.includes("replace-with") ||
    lower.includes("change-in-production") ||
    lower.includes("password@ep-your") ||
    lower === "your-secret"
  );
}

function runDocker(dockerArgs, mode) {
  const exe = mode === "wsl" ? "wsl" : "docker";
  const fullArgs = mode === "wsl" ? ["docker", ...dockerArgs] : dockerArgs;
  console.log(`\n▶ ${exe} ${fullArgs.join(" ")}`);
  const res = spawnSync(exe, fullArgs, { cwd: ROOT, stdio: "inherit" });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

function ensureTlsCerts() {
  const certsDir = path.join(ROOT, "website", "certs");
  const crtPath = path.join(certsDir, "server.crt");
  const keyPath = path.join(certsDir, "server.key");

  if (!forceFlag && fs.existsSync(crtPath) && fs.existsSync(keyPath)) {
    console.log("✔ TLS certificates already exist in website/certs/");
    return;
  }

  fs.mkdirSync(certsDir, { recursive: true });
  const opensslArgs = [
    "req",
    "-x509",
    "-nodes",
    "-days",
    "365",
    "-newkey",
    "rsa:2048",
    "-keyout",
    "website/certs/server.key",
    "-out",
    "website/certs/server.crt",
    "-subj",
    "/CN=localhost",
  ];

  // Try native openssl first, then wsl openssl on Windows
  let res = spawnSync("openssl", opensslArgs, { cwd: ROOT, stdio: "pipe" });
  if (res.status !== 0 && process.platform === "win32") {
    res = spawnSync("wsl", ["openssl", ...opensslArgs], { cwd: ROOT, stdio: "pipe" });
  }

  if (res.status === 0) {
    console.log("✔ Generated self-signed TLS certificate (website/certs/server.crt & server.key)");
  } else {
    console.warn("⚠ Could not auto-generate TLS certs (openssl not found). Generate website/certs/server.crt & server.key manually.");
  }
}

function setupSystem() {
  console.log("🔧 Running HRMS full system setup (generating secrets, env files & TLS certs)...\n");

  const rootEnvPath = path.join(ROOT, ".env");
  const existingRoot = fs.existsSync(rootEnvPath) ? parseEnv(fs.readFileSync(rootEnvPath, "utf8")) : new Map();

  const pick = (key, generator) => {
    const prev = existingRoot.get(key);
    if (!forceFlag && prev && !isPlaceholder(prev)) return prev;
    return generator();
  };

  const cfg = {
    APP_VERSION: existingRoot.get("APP_VERSION") || "1.0.0",
    HTTP_PORT: existingRoot.get("HTTP_PORT") || "80",
    HTTPS_PORT: existingRoot.get("HTTPS_PORT") || "443",
    ADMINER_PORT: existingRoot.get("ADMINER_PORT") || "8080",
    MINIO_CONSOLE_PORT: existingRoot.get("MINIO_CONSOLE_PORT") || "9001",
    CHATBOT_PORT: existingRoot.get("CHATBOT_PORT") || "3001",
    POSTGRES_DB: existingRoot.get("POSTGRES_DB") || "hrms",
    POSTGRES_USER: existingRoot.get("POSTGRES_USER") || "hrms_user",
    POSTGRES_PASSWORD: pick("POSTGRES_PASSWORD", () => randHex(20)),
    REDIS_PASSWORD: pick("REDIS_PASSWORD", () => randHex(20)),
    MINIO_ROOT_USER: existingRoot.get("MINIO_ROOT_USER") || "hrms_minio",
    MINIO_ROOT_PASSWORD: pick("MINIO_ROOT_PASSWORD", () => randHex(20)),
    MINIO_BUCKET: existingRoot.get("MINIO_BUCKET") || "hrms-files",
    OPENSEARCH_USERNAME: existingRoot.get("OPENSEARCH_USERNAME") || "admin",
    OPENSEARCH_PASSWORD: pick("OPENSEARCH_PASSWORD", () => randStrongPassword()),
    OPENSEARCH_SECURITY_DISABLED: existingRoot.get("OPENSEARCH_SECURITY_DISABLED") || "true",
    AUTH_SECRET: pick("AUTH_SECRET", () => randHex(32)),
    MCP_OAUTH_SECRET: pick("MCP_OAUTH_SECRET", () => randHex(32)),
    AI_ENCRYPTION_KEY: pick("AI_ENCRYPTION_KEY", () => randHex(32)),
    COOKIE_SECURE: existingRoot.get("COOKIE_SECURE") || "true",
    ALLOWED_ORIGINS: existingRoot.get("ALLOWED_ORIGINS") || "https://localhost,http://localhost:3000,http://localhost:3001",
    QDRANT_API_KEY: pick("QDRANT_API_KEY", () => randHex(24)),
    MCP_OAUTH_CLIENT_ID: existingRoot.get("MCP_OAUTH_CLIENT_ID") || "hr-mcp-production",
    MCP_OAUTH_CLIENT_SECRET: pick("MCP_OAUTH_CLIENT_SECRET", () => `hrms_mcp_${crypto.randomBytes(24).toString("base64url")}`),
    NEXT_PUBLIC_HRMS_URL: existingRoot.get("NEXT_PUBLIC_HRMS_URL") || "https://localhost",
  };

  // 1. Write root .env
  const rootEnvBody = `# Auto-generated by: npm run system:setup
APP_VERSION=${cfg.APP_VERSION}
HTTP_PORT=${cfg.HTTP_PORT}
HTTPS_PORT=${cfg.HTTPS_PORT}
ADMINER_PORT=${cfg.ADMINER_PORT}
MINIO_CONSOLE_PORT=${cfg.MINIO_CONSOLE_PORT}
CHATBOT_PORT=${cfg.CHATBOT_PORT}

# PostgreSQL
POSTGRES_DB=${cfg.POSTGRES_DB}
POSTGRES_USER=${cfg.POSTGRES_USER}
POSTGRES_PASSWORD=${cfg.POSTGRES_PASSWORD}

# Redis
REDIS_PASSWORD=${cfg.REDIS_PASSWORD}

# MinIO (Private S3 Storage)
MINIO_ROOT_USER=${cfg.MINIO_ROOT_USER}
MINIO_ROOT_PASSWORD=${cfg.MINIO_ROOT_PASSWORD}
MINIO_BUCKET=${cfg.MINIO_BUCKET}

# OpenSearch
OPENSEARCH_USERNAME=${cfg.OPENSEARCH_USERNAME}
OPENSEARCH_PASSWORD=${cfg.OPENSEARCH_PASSWORD}
OPENSEARCH_SECURITY_DISABLED=${cfg.OPENSEARCH_SECURITY_DISABLED}

# Auth & Security Secrets
AUTH_SECRET=${cfg.AUTH_SECRET}
MCP_OAUTH_SECRET=${cfg.MCP_OAUTH_SECRET}
AI_ENCRYPTION_KEY=${cfg.AI_ENCRYPTION_KEY}
COOKIE_SECURE=${cfg.COOKIE_SECURE}
ALLOWED_ORIGINS=${cfg.ALLOWED_ORIGINS}

# Optional AI Stack (profiles: ["ai"])
QDRANT_API_KEY=${cfg.QDRANT_API_KEY}
MCP_OAUTH_CLIENT_ID=${cfg.MCP_OAUTH_CLIENT_ID}
MCP_OAUTH_CLIENT_SECRET=${cfg.MCP_OAUTH_CLIENT_SECRET}
NEXT_PUBLIC_HRMS_URL=${cfg.NEXT_PUBLIC_HRMS_URL}
`;
  fs.writeFileSync(rootEnvPath, rootEnvBody, "utf8");
  console.log("✔ Configured root .env with strong cryptographic secrets");

  // 2. Write website/.env (synced for local CLI/Prisma dev & Docker)
  const websiteEnvPath = path.join(ROOT, "website", ".env");
  const websiteEnvBody = `# Synced by: npm run system:setup
DATABASE_URL="postgresql://${cfg.POSTGRES_USER}:${cfg.POSTGRES_PASSWORD}@localhost:5432/${cfg.POSTGRES_DB}?schema=public"
REDIS_URL="redis://:${cfg.REDIS_PASSWORD}@localhost:6379/0"
AUTH_SECRET="${cfg.AUTH_SECRET}"
MCP_OAUTH_SECRET="${cfg.MCP_OAUTH_SECRET}"
AI_ENCRYPTION_KEY="${cfg.AI_ENCRYPTION_KEY}"
COOKIE_SECURE="${cfg.COOKIE_SECURE}"
ALLOWED_ORIGINS="${cfg.ALLOWED_ORIGINS}"
MINIO_ENDPOINT="http://localhost:9000"
MINIO_ACCESS_KEY="${cfg.MINIO_ROOT_USER}"
MINIO_SECRET_KEY="${cfg.MINIO_ROOT_PASSWORD}"
MINIO_BUCKET="${cfg.MINIO_BUCKET}"
OPENSEARCH_URL="http://localhost:9200"
OPENSEARCH_USERNAME="${cfg.OPENSEARCH_USERNAME}"
OPENSEARCH_PASSWORD="${cfg.OPENSEARCH_PASSWORD}"
`;
  fs.writeFileSync(websiteEnvPath, websiteEnvBody, "utf8");
  console.log("✔ Synced website/.env");

  // 3. Write mcp-server/.env
  const mcpEnvPath = path.join(ROOT, "mcp-server", ".env");
  const mcpEnvBody = `# Synced by: npm run system:setup
APP_ENV=development
LOG_LEVEL=INFO
HR_API_BASE_URL=http://localhost:3000
OAUTH_TOKEN_URL=http://localhost:3000/api/oauth/token
OAUTH_CLIENT_ID=${cfg.MCP_OAUTH_CLIENT_ID}
OAUTH_CLIENT_SECRET=${cfg.MCP_OAUTH_CLIENT_SECRET}
MCP_OAUTH_SECRET=${cfg.MCP_OAUTH_SECRET}
OAUTH_VERIFY_TLS=false
REDIS_URL=redis://:${cfg.REDIS_PASSWORD}@localhost:6379/1
QDRANT_URL=http://localhost:6333
QDRANT_API_KEY=${cfg.QDRANT_API_KEY}
QDRANT_COLLECTION=hrms_documents
AI_ENCRYPTION_KEY=${cfg.AI_ENCRYPTION_KEY}
`;
  fs.writeFileSync(mcpEnvPath, mcpEnvBody, "utf8");
  console.log("✔ Synced mcp-server/.env");

  // 4. Generate TLS certs for Nginx
  ensureTlsCerts();

  console.log("\n✅ System setup complete!");
  console.log("Next steps:");
  console.log("  Ubuntu host:      npm run ubuntu:build  &&  npm run ubuntu:up  &&  npm run ubuntu:init-db");
  console.log("  Windows WSL host: npm run wsl:build     &&  npm run wsl:up     &&  npm run wsl:init-db");
  console.log("  (Add :all to include Adminer + Qdrant + MCP Server + Chatbot UI, e.g. npm run wsl:up:all)");
}

function profileArgs() {
  return allProfiles ? ["--profile", "tools", "--profile", "ai"] : [];
}

switch (command) {
  case "setup":
    setupSystem();
    break;
  case "build":
    runDocker(["compose", ...profileArgs(), "build"], target);
    break;
  case "up":
    runDocker(["compose", ...profileArgs(), "up", "-d"], target);
    break;
  case "down":
    runDocker(["compose", "--profile", "tools", "--profile", "ai", "down"], target);
    break;
  case "status":
    runDocker(["compose", "--profile", "tools", "--profile", "ai", "ps"], target);
    break;
  case "logs":
    runDocker(["compose", "logs", "-f", "--tail=100", "web-service"], target);
    break;
  case "init-db":
    runDocker(["compose", "exec", "web-service", "bun", "x", "prisma@6", "db", "push", "--skip-generate"], target);
    runDocker(["compose", "exec", "web-service", "bun", "prisma/seed.ts"], target);
    runDocker(["compose", "exec", "web-service", "bun", "scripts/reindex-search.ts"], target);
    console.log("\n✅ PostgreSQL schema pushed, demo data seeded, and OpenSearch index built!");
    break;
  default:
    console.log(`HRMS System CLI
Usage:
  npm run system:setup           Generate all secrets (.env, website/.env, mcp-server/.env) & TLS certs
  npm run ubuntu:build           Build standalone Website on Ubuntu host
  npm run ubuntu:build:all       Build ALL services (Website + Adminer + AI stack) on Ubuntu host
  npm run ubuntu:up              Start standalone Website on Ubuntu host
  npm run ubuntu:up:all          Start ALL services on Ubuntu host
  npm run ubuntu:init-db         Push schema, seed PostgreSQL & build OpenSearch index (Ubuntu)
  npm run wsl:build              Build standalone Website on Windows WSL Docker
  npm run wsl:build:all          Build ALL services on Windows WSL Docker
  npm run wsl:up                 Start standalone Website on Windows WSL Docker
  npm run wsl:up:all             Start ALL services on Windows WSL Docker
  npm run wsl:init-db            Push schema, seed PostgreSQL & build OpenSearch index (WSL)
`);
}
