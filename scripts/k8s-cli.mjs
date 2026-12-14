#!/usr/bin/env node
/**
 * HRMS 3-Machine Kubernetes (k3s) Orchestration CLI
 * Zero external dependencies — works on Node.js >= 18 or Bun.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  ".."
);

const args = process.argv.slice(2);
const command = args[0] || "help";

function getFlag(name, fallback = "") {
  const idx = args.indexOf(name);
  return idx !== -1 && args[idx + 1] ? args[idx + 1] : fallback;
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
  const p = path.join(ROOT, ".env");
  return fs.existsSync(p) ? parseEnv(fs.readFileSync(p, "utf8")) : new Map();
}

function run(exe, cmdArgs, { input = undefined, allowFail = false, quiet = false } = {}) {
  if (!quiet) {
    const safe = cmdArgs.map((a) =>
      /(SECRET|PASSWORD|KEY|DATABASE_URL|REDIS_URL|docker-password)=/.test(a)
        ? a.replace(/([^=]+=).*/, "$1***")
        : a
    );
    console.log(`\n▶ ${exe} ${safe.join(" ")}`);
  }
  const res = spawnSync(exe, cmdArgs, {
    cwd: ROOT,
    input,
    encoding: "utf8",
    stdio: input !== undefined ? ["pipe", "inherit", "inherit"] : quiet ? "pipe" : "inherit",
  });
  if (res.status !== 0 && !allowFail) {
    process.exit(res.status ?? 1);
  }
  return res;
}

function buildAndPush() {
  const registry = getFlag("--registry", process.env.REGISTRY_PREFIX || "ghcr.io/jayyy-mark").replace(/\/+$/, "");
  const tag = getFlag("--tag", process.env.IMAGE_TAG || "1.0.0");
  const useWsl = process.platform === "win32" && !args.includes("--native");
  const dockerExe = useWsl ? "wsl" : "docker";
  const prefix = useWsl ? ["docker"] : [];

  const images = [
    { name: "hrms-web", context: "website" },
    { name: "hrms-mcp", context: "mcp-server" },
    { name: "hrms-chatbot-ui", context: "chatbot-ui" },
  ];

  console.log(`🏗️  Building & pushing HRMS images to ${registry} (tag: ${tag})...\n`);
  for (const img of images) {
    const fullTag = `${registry}/${img.name}:${tag}`;
    run(dockerExe, [...prefix, "build", "-t", fullTag, `./${img.context}`]);
    run(dockerExe, [...prefix, "push", fullTag]);
  }
  console.log(`\n✅ Pushed all 3 images to ${registry} with tag ${tag}!`);
}

function applySecrets() {
  const rootEnvPath = path.join(ROOT, ".env");
  if (!fs.existsSync(rootEnvPath)) {
    console.log("ℹ Root .env not found — running `npm run system:setup` first to generate strong secrets...");
    run("node", ["scripts/system-cli.mjs", "setup"]);
  }

  const env = readRootEnv();
  const pgUser = env.get("POSTGRES_USER") || "hrms_user";
  const pgDb = env.get("POSTGRES_DB") || "hrms";
  const pgPass = env.get("POSTGRES_PASSWORD");
  const redisPass = env.get("REDIS_PASSWORD");
  const minioPass = env.get("MINIO_ROOT_PASSWORD");
  const osPass = env.get("OPENSEARCH_PASSWORD");
  const authSecret = env.get("AUTH_SECRET");
  const mcpOauthSecret = env.get("MCP_OAUTH_SECRET");
  const aiEncKey = env.get("AI_ENCRYPTION_KEY");
  const qdrantKey = env.get("QDRANT_API_KEY");
  const clientId = env.get("MCP_OAUTH_CLIENT_ID") || "hr-mcp-production";
  const clientSecret =
    env.get("MCP_OAUTH_CLIENT_SECRET") || `hrms_mcp_${crypto.randomBytes(24).toString("base64url")}`;
  const geminiKey = env.get("GEMINI_API_KEY") || process.env.GEMINI_API_KEY || "";

  if (!pgPass || !redisPass || !authSecret || !mcpOauthSecret) {
    console.error("❌ Missing required secrets in .env. Run `npm run system:setup` first.");
    process.exit(1);
  }

  // Ensure namespace exists
  run("kubectl", ["apply", "-f", "k8s/namespace.yaml"]);

  // Build Secret YAML via dry-run and apply cleanly (never writes secrets to disk)
  const literals = [
    `POSTGRES_PASSWORD=${pgPass}`,
    `REDIS_PASSWORD=${redisPass}`,
    `MINIO_ROOT_PASSWORD=${minioPass}`,
    `OPENSEARCH_PASSWORD=${osPass}`,
    `AUTH_SECRET=${authSecret}`,
    `MCP_OAUTH_SECRET=${mcpOauthSecret}`,
    `AI_ENCRYPTION_KEY=${aiEncKey}`,
    `QDRANT_API_KEY=${qdrantKey}`,
    `MCP_OAUTH_CLIENT_ID=${clientId}`,
    `MCP_OAUTH_CLIENT_SECRET=${clientSecret}`,
    `GEMINI_API_KEY=${geminiKey}`,
    `DATABASE_URL=postgresql://${pgUser}:${pgPass}@postgres:5432/${pgDb}?schema=public`,
    `MCP_DATABASE_URL=postgresql://${pgUser}:${pgPass}@postgres:5432/${pgDb}`,
    `REDIS_URL=redis://:${redisPass}@redis:6379/0`,
    `MCP_REDIS_URL=redis://:${redisPass}@redis:6379/1`,
  ];

  const createArgs = [
    "create",
    "secret",
    "generic",
    "hrms-secrets",
    "--namespace",
    "hrms",
    "--dry-run=client",
    "-o",
    "yaml",
    ...literals.map((kv) => `--from-literal=${kv}`),
  ];

  const yamlRes = run("kubectl", createArgs, { quiet: true });
  run("kubectl", ["apply", "-f", "-"], { input: yamlRes.stdout });
  console.log("✔ Applied `hrms-secrets` in namespace `hrms`");

  // Optional GHCR pull secret if CR_PAT & GITHUB_USER are exported
  const ghUser = process.env.GITHUB_USER || "";
  const ghPat = process.env.CR_PAT || "";
  if (ghUser && ghPat) {
    const pullYaml = run(
      "kubectl",
      [
        "create",
        "secret",
        "docker-registry",
        "ghcr-secret",
        "--namespace",
        "hrms",
        "--docker-server=ghcr.io",
        `--docker-username=${ghUser}`,
        `--docker-password=${ghPat}`,
        "--dry-run=client",
        "-o",
        "yaml",
      ],
      { quiet: true }
    );
    run("kubectl", ["apply", "-f", "-"], { input: pullYaml.stdout });
    console.log("✔ Applied `ghcr-secret` for pulling private GHCR images");
  } else {
    console.log("ℹ Skipped `ghcr-secret` (only needed if GHCR packages are private; set GITHUB_USER + CR_PAT to auto-create)");
  }
}

function readK8sSecretValue(key) {
  const res = run(
    "kubectl",
    ["-n", "hrms", "get", "secret", "hrms-secrets", "-o", `jsonpath={.data.${key}}`],
    { quiet: true, allowFail: true }
  );
  if (res.status !== 0 || !res.stdout) return "";
  return Buffer.from(res.stdout.trim(), "base64").toString("utf8");
}

function syncOAuth() {
  console.log("\n🔐 Syncing OAuth 2.0 client credentials & Gemini defaults into Kubernetes PostgreSQL...");
  const env = readRootEnv();
  const clientId = readK8sSecretValue("MCP_OAUTH_CLIENT_ID") || env.get("MCP_OAUTH_CLIENT_ID") || "hr-mcp-production";
  const clientSecret = readK8sSecretValue("MCP_OAUTH_CLIENT_SECRET") || env.get("MCP_OAUTH_CLIENT_SECRET") || "";
  const geminiKey = readK8sSecretValue("GEMINI_API_KEY") || env.get("GEMINI_API_KEY") || "";

  if (!clientSecret) {
    console.error("❌ MCP_OAUTH_CLIENT_SECRET not found in hrms-secrets or .env. Run `npm run k8s:secrets` first.");
    process.exit(1);
  }

  run("kubectl", [
    "-n",
    "hrms",
    "exec",
    "deploy/web-service",
    "--",
    "env",
    `MCP_OAUTH_CLIENT_ID=${clientId}`,
    `MCP_OAUTH_CLIENT_SECRET=${clientSecret}`,
    `GEMINI_API_KEY=${geminiKey}`,
    "bun",
    "scripts/setup-oauth.ts",
  ]);

  const verifyJs = `
    const body = new URLSearchParams({
      grant_type: "client_credentials",
      client_id: process.env.MCP_OAUTH_CLIENT_ID || "hr-mcp-production",
      client_secret: process.env.MCP_OAUTH_CLIENT_SECRET || "",
    });
    fetch("http://127.0.0.1:3000/api/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    }).then(async (r) => {
      const t = await r.text();
      if (!r.ok) { console.error("OAuth check failed:", r.status, t); process.exit(1); }
      console.log("✔ Live Kubernetes OAuth 2.0 check passed (HTTP 200 OK)");
    });
  `;

  run("kubectl", [
    "-n",
    "hrms",
    "exec",
    "deploy/web-service",
    "--",
    "env",
    `MCP_OAUTH_CLIENT_ID=${clientId}`,
    `MCP_OAUTH_CLIENT_SECRET=${clientSecret}`,
    "bun",
    "-e",
    verifyJs,
  ]);

  run("kubectl", ["-n", "hrms", "rollout", "restart", "deploy/mcp-server"], { allowFail: true });
  console.log("✅ OAuth 2.0 synced & mcp-server restarted!");
}

function deployAll() {
  console.log("🚀 Deploying full HRMS stack across Kubernetes cluster...\n");
  applySecrets();

  console.log("\n📦 Step 1/4: Applying Kubernetes manifests (`kubectl apply -k k8s/`)...");
  run("kubectl", ["apply", "-k", "k8s/"]);

  console.log("\n⏳ Step 2/4: Waiting for PostgreSQL & Redis to be ready...");
  run("kubectl", ["-n", "hrms", "rollout", "status", "statefulset/postgres", "--timeout=180s"]);
  run("kubectl", ["-n", "hrms", "rollout", "status", "statefulset/redis", "--timeout=120s"]);

  console.log("\n🗄️  Step 3/4: Running `hrms-bootstrap-job` (Schema + Seed + Search Index + Auto-OAuth)...");
  run("kubectl", ["-n", "hrms", "delete", "job", "hrms-bootstrap-job", "--ignore-not-found"]);
  run("kubectl", ["apply", "-f", "k8s/init-job.yaml"]);
  run("kubectl", ["-n", "hrms", "wait", "--for=condition=complete", "job/hrms-bootstrap-job", "--timeout=300s"]);

  console.log("\n🌐 Step 4/4: Waiting for Website, MCP Server & Chatbot UI deployments...");
  run("kubectl", ["-n", "hrms", "rollout", "status", "deploy/web-service", "--timeout=180s"]);
  run("kubectl", ["-n", "hrms", "rollout", "status", "deploy/mcp-server", "--timeout=180s"], { allowFail: true });
  run("kubectl", ["-n", "hrms", "rollout", "status", "deploy/chatbot-ui", "--timeout=180s"], { allowFail: true });

  console.log("\n✅ HRMS 3-Machine Kubernetes Deployment Complete!");
  printStatus();
}

function printStatus() {
  run("kubectl", ["get", "nodes", "-o", "wide"]);
  run("kubectl", ["-n", "hrms", "get", "pods,svc,pvc,ingress"]);
}

switch (command) {
  case "build-push":
    buildAndPush();
    break;
  case "secrets":
    applySecrets();
    break;
  case "deploy":
    deployAll();
    break;
  case "sync-oauth":
    syncOAuth();
    break;
  case "status":
    printStatus();
    break;
  default:
    console.log(`HRMS Kubernetes CLI (3-Machine k3s Cluster)
Usage:
  npm run k8s:build-push    Build & push Web, MCP & Chatbot Docker images to GHCR
  npm run k8s:secrets       Generate/sync .env & create hrms-secrets (+ optional ghcr-secret) in cluster
  npm run k8s:deploy        Full deploy: secrets + manifests + DB seed + search index + OAuth 2.0 setup
  npm run k8s:sync-oauth    Re-sync & verify MCP OAuth 2.0 client and restart mcp-server
  npm run k8s:status        Show all 3 nodes, pods, PVCs, services, and ingress
`);
}
