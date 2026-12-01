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
const noBuild = args.includes("--no-build");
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

function readRootEnv() {
  const rootEnvPath = path.join(ROOT, ".env");
  return fs.existsSync(rootEnvPath) ? parseEnv(fs.readFileSync(rootEnvPath, "utf8")) : new Map();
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

function runDocker(dockerArgs, mode, { allowFail = false, quiet = false } = {}) {
  const exe = mode === "wsl" ? "wsl" : "docker";
  const fullArgs = mode === "wsl" ? ["docker", ...dockerArgs] : dockerArgs;
  if (!quiet) {
    // Mask any secret env values passed via -e KEY=VALUE before printing
    const safeDisplay = fullArgs.map((arg) =>
      /^(MCP_OAUTH_CLIENT_SECRET|GEMINI_API_KEY|OPENAI_API_KEY|ANTHROPIC_API_KEY)=.+/.test(arg)
        ? `${arg.split("=")[0]}=***`
        : arg
    );
    console.log(`\n▶ ${exe} ${safeDisplay.join(" ")}`);
  }
  const res = spawnSync(exe, fullArgs, { cwd: ROOT, stdio: quiet ? "pipe" : "inherit" });
  if (res.status !== 0 && !allowFail) {
    process.exit(res.status ?? 1);
  }
  return res;
}

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // brief synchronous wait (no external deps)
  }
}

function waitForWebService(mode, timeoutSec = 90) {
  console.log("\n⏳ Waiting for web-service to become ready...");
  const deadline = Date.now() + timeoutSec * 1000;
  while (Date.now() < deadline) {
    const res = runDocker(
      [
        "compose",
        "exec",
        "-T",
        "web-service",
        "bun",
        "-e",
        "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))",
      ],
      mode,
      { allowFail: true, quiet: true }
    );
    if (res.status === 0) {
      console.log("✔ web-service is healthy!");
      return;
    }
    sleepSync(2500);
  }
  console.warn("⚠ web-service health check timed out; continuing anyway...");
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

function setupSystem({ quietNextSteps = false } = {}) {
  console.log("🔧 Running HRMS environment & secrets setup (.env, website/.env, mcp-server/.env & TLS certs)...\n");

  const rootEnvPath = path.join(ROOT, ".env");
  const existingRoot = readRootEnv();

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
    // Preserve user-configured AI provider keys & defaults
    GEMINI_API_KEY: existingRoot.get("GEMINI_API_KEY") || "",
    OPENAI_API_KEY: existingRoot.get("OPENAI_API_KEY") || "",
    ANTHROPIC_API_KEY: existingRoot.get("ANTHROPIC_API_KEY") || "",
    DEFAULT_LLM_PROVIDER: existingRoot.get("DEFAULT_LLM_PROVIDER") || "gemini",
    DEFAULT_LLM_MODEL: existingRoot.get("DEFAULT_LLM_MODEL") || "gemini-3.5-flash-lite",
    DEFAULT_EMBEDDING_MODEL: existingRoot.get("DEFAULT_EMBEDDING_MODEL") || "gemini-embedding-2",
  };

  // 1. Write root .env
  const rootEnvBody = `# Auto-generated by: npm run system:setup / npm run setup:all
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

# AI Provider Keys & Defaults (preserved across setups)
GEMINI_API_KEY=${cfg.GEMINI_API_KEY}
OPENAI_API_KEY=${cfg.OPENAI_API_KEY}
ANTHROPIC_API_KEY=${cfg.ANTHROPIC_API_KEY}
DEFAULT_LLM_PROVIDER=${cfg.DEFAULT_LLM_PROVIDER}
DEFAULT_LLM_MODEL=${cfg.DEFAULT_LLM_MODEL}
DEFAULT_EMBEDDING_MODEL=${cfg.DEFAULT_EMBEDDING_MODEL}
`;
  fs.writeFileSync(rootEnvPath, rootEnvBody, "utf8");
  console.log("✔ Configured root .env with strong cryptographic secrets");

  // 2. Write website/.env (synced for local CLI/Prisma dev & Docker)
  const websiteEnvPath = path.join(ROOT, "website", ".env");
  const websiteEnvBody = `# Synced by: npm run system:setup / npm run setup:all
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
  const mcpEnvBody = `# Synced by: npm run system:setup / npm run setup:all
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
GEMINI_API_KEY=${cfg.GEMINI_API_KEY}
DEFAULT_LLM_PROVIDER=${cfg.DEFAULT_LLM_PROVIDER}
DEFAULT_LLM_MODEL=${cfg.DEFAULT_LLM_MODEL}
DEFAULT_EMBEDDING_MODEL=${cfg.DEFAULT_EMBEDDING_MODEL}
`;
  fs.writeFileSync(mcpEnvPath, mcpEnvBody, "utf8");
  console.log("✔ Synced mcp-server/.env");

  // 4. Generate TLS certs for Nginx
  ensureTlsCerts();

  if (!quietNextSteps) {
    console.log("\n✅ Environment & secrets setup complete!");
    console.log("Next steps:");
    console.log("  One-command FULL setup (Website + DB + OAuth + MCP + Chatbot): npm run setup:all");
    console.log("  Standalone Website only: npm run wsl:build && npm run wsl:up && npm run wsl:init-db");
  }

  return cfg;
}

function setupOAuth(mode) {
  console.log("\n🔐 Provisioning OAuth 2.0 client & MCP AI configuration in PostgreSQL...");
  const env = readRootEnv();
  const clientId = env.get("MCP_OAUTH_CLIENT_ID") || "hr-mcp-production";
  const clientSecret = env.get("MCP_OAUTH_CLIENT_SECRET") || "";
  const geminiKey = env.get("GEMINI_API_KEY") || "";

  if (!clientSecret) {
    console.error("❌ MCP_OAUTH_CLIENT_SECRET is missing in root .env. Run `npm run system:setup` first.");
    process.exit(1);
  }

  // 1. Provision OAuthClient + mcpEnabled + default Gemini AI config inside web-service
  runDocker(
    [
      "compose",
      "exec",
      "-T",
      "-e",
      `MCP_OAUTH_CLIENT_ID=${clientId}`,
      "-e",
      `MCP_OAUTH_CLIENT_SECRET=${clientSecret}`,
      "-e",
      `GEMINI_API_KEY=${geminiKey}`,
      "web-service",
      "bun",
      "scripts/setup-oauth.ts",
    ],
    mode
  );

  // 2. Verify live OAuth 2.0 token acquisition against web-service
  const verifyScript = `
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: process.env.MCP_OAUTH_CLIENT_ID || "",
      client_secret: process.env.MCP_OAUTH_CLIENT_SECRET || "",
    });
    const res = await fetch("http://127.0.0.1:3000/api/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const text = await res.text();
    if (!res.ok) {
      console.error("OAuth verification failed:", res.status, text);
      process.exit(1);
    }
    const json = JSON.parse(text);
    console.log("✔ Live OAuth 2.0 token check passed (HTTP 200 OK, expires_in=" + json.expires_in + "s)");
  `;

  runDocker(
    [
      "compose",
      "exec",
      "-T",
      "-e",
      `MCP_OAUTH_CLIENT_ID=${clientId}`,
      "-e",
      `MCP_OAUTH_CLIENT_SECRET=${clientSecret}`,
      "web-service",
      "bun",
      "-e",
      verifyScript,
    ],
    mode
  );
}

function initDatabase(mode) {
  console.log("\n🗄️  Initializing PostgreSQL schema, demo seed data, and OpenSearch index...");
  runDocker(["compose", "exec", "-T", "web-service", "bun", "x", "prisma@6", "db", "push", "--skip-generate"], mode);
  runDocker(["compose", "exec", "-T", "web-service", "bun", "prisma/seed.ts"], mode);
  runDocker(["compose", "exec", "-T", "web-service", "bun", "scripts/reindex-search.ts"], mode);
  console.log("✔ PostgreSQL schema pushed, demo data seeded, and OpenSearch index built!");
}

function bootstrapAll(mode) {
  console.log("🚀 Starting ONE-COMMAND COMPLETE HRMS Platform Setup (Website + DB + OAuth + MCP + Chatbot AI)...\n");

  // Step 1: Secrets, .env sync, TLS certs
  const cfg = setupSystem({ quietNextSteps: true });

  // Step 2: Build all images (Website + MCP Server + Chatbot UI)
  if (!noBuild) {
    console.log("\n🏗️  Step 2/6: Building all Docker images (Core + Tools + AI)...");
    runDocker(["compose", "--profile", "tools", "--profile", "ai", "build"], mode);
  } else {
    console.log("\n⏭️  Step 2/6: Skipping image build (--no-build)");
  }

  // Step 3: Start all services (Postgres, Redis, MinIO, OpenSearch, Website, Nginx, Adminer, Qdrant, MCP, Chatbot)
  console.log("\n🐳 Step 3/6: Starting all Docker services...");
  runDocker(["compose", "--profile", "tools", "--profile", "ai", "up", "-d"], mode);

  // Step 4: Wait for Website to be healthy
  console.log("\n🩺 Step 4/6: Checking service health...");
  waitForWebService(mode, 120);

  // Step 5: Push Prisma schema, seed database, build OpenSearch index
  console.log("\n🗄️  Step 5/6: Pushing schema, seeding database & indexing OpenSearch...");
  initDatabase(mode);

  // Step 6: Provision OAuth 2.0 client for MCP Chatbot AI + verify live token issuance
  console.log("\n🔐 Step 6/6: Provisioning & verifying OAuth 2.0 for MCP Chatbot AI...");
  setupOAuth(mode);

  // Restart mcp-server so it picks up fresh OAuth state cleanly
  runDocker(["compose", "--profile", "ai", "restart", "mcp-server"], mode, { allowFail: true });

  console.log(`
════════════════════════════════════════════════════════════════════════
✅ COMPLETE HRMS PLATFORM SETUP FINISHED!
════════════════════════════════════════════════════════════════════════
🌐 Main HRMS Website : https://localhost  (HTTP port ${cfg.HTTP_PORT} / HTTPS port ${cfg.HTTPS_PORT})
🤖 AI Chatbot UI     : http://localhost:${cfg.CHATBOT_PORT}
🗄️  Adminer DB UI     : http://localhost:${cfg.ADMINER_PORT}
📦 MinIO Console     : http://localhost:${cfg.MINIO_CONSOLE_PORT}
🔐 OAuth 2.0 Client  : ${cfg.MCP_OAUTH_CLIENT_ID} (Provisioned & Verified HTTP 200 OK)
${cfg.GEMINI_API_KEY ? "✨ Gemini API Key    : Configured in .env" : "⚠  Gemini API Key    : Not set yet — add GEMINI_API_KEY in .env or Chatbot Settings"}
════════════════════════════════════════════════════════════════════════
`);
}

function profileArgs() {
  return allProfiles ? ["--profile", "tools", "--profile", "ai"] : [];
}

switch (command) {
  case "setup":
    setupSystem();
    break;
  case "bootstrap":
    bootstrapAll(target);
    break;
  case "setup-oauth":
    setupOAuth(target);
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
    initDatabase(target);
    if (readRootEnv().get("MCP_OAUTH_CLIENT_SECRET")) {
      setupOAuth(target);
    }
    break;
  default:
    console.log(`HRMS System CLI
Usage:
  npm run setup:all              ONE-COMMAND FULL SETUP (Env + TLS + Build + Start + DB + OAuth + MCP + Chatbot)
  npm run wsl:setup:all          One-command full setup on Windows WSL2 Docker
  npm run ubuntu:setup:all       One-command full setup on Ubuntu/Linux host
  npm run setup:oauth            Provision & verify OAuth 2.0 client for MCP Chatbot AI
  npm run system:setup           Generate/sync .env files & TLS certs only
  npm run wsl:build:all          Build ALL services on Windows WSL Docker
  npm run wsl:up:all             Start ALL services on Windows WSL Docker
  npm run wsl:init-db            Push schema, seed PostgreSQL, reindex OpenSearch & sync OAuth
`);
}
