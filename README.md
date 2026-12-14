# HRMS Platform — Standalone Website & Full-Stack Setup Guide

A production-hardened Human Resource Management System (HRMS) with multi-company group hierarchy, 3-tier RBAC scoping, OpenSearch global search, MinIO private document storage, Redis caching/SSE pub-sub, an Expo mobile app, and an optional LangGraph/MCP/Qdrant AI Assistant.

> **Standalone Guarantee:** The core HRMS `website` runs **100% standalone** with zero dependency on the AI/MCP stack. Only `mcp-server` and `chatbot-ui` depend on `website` — never the reverse.

---

## One-Command Complete Setup (Everything in 1 Command)

Run a single command from the project root (`d:\GSI\projects\hrms`) to generate all secrets & TLS certs, sync `.env` files (preserving your `GEMINI_API_KEY`), build & start all Docker services (Website + Postgres + Redis + MinIO + OpenSearch + Nginx + Adminer + Qdrant + MCP Server + Chatbot UI), push & seed the database, index OpenSearch, **provision & verify OAuth 2.0 for the MCP AI Chatbot**, and enable Gemini defaults:

```bash
# Auto-detects Windows (WSL2 Docker) or Ubuntu/Linux
npm run setup:all

# Or target explicitly:
npm run wsl:setup:all      # Windows + WSL2 Docker
npm run ubuntu:setup:all   # Ubuntu / Linux host

# Re-sync & verify OAuth 2.0 only (without rebuilding):
npm run setup:oauth
```

### Individual Commands (Optional)

### 1. First-Time Secrets & `.env` Setup Only
```bash
npm run system:setup
# To regenerate and overwrite all existing secrets:
npm run system:setup:force
```

### 2. Build, Start & Initialize Database

| Action | Ubuntu / Linux Host | Windows Host (WSL Docker) | Auto-Detect (OS) |
| --- | --- | --- | --- |
| **Build Standalone Website** | `npm run ubuntu:build` | `npm run wsl:build` | `npm run docker:build` |
| **Build ALL Services (Core + Adminer + AI)** | `npm run ubuntu:build:all` | `npm run wsl:build:all` | `npm run docker:build:all` |
| **Start Standalone Website** | `npm run ubuntu:up` | `npm run wsl:up` | `npm run docker:up` |
| **Start ALL Services (Core + Adminer + AI)** | `npm run ubuntu:up:all` | `npm run wsl:up:all` | `npm run docker:up:all` |
| **Push Schema, Seed DB & Reindex Search** | `npm run ubuntu:init-db` | `npm run wsl:init-db` | `npm run docker:init-db` |
| **Check Container Status** | `npm run ubuntu:status` | `npm run wsl:status` | `npm run docker:status` |
| **Follow Website Logs** | `npm run ubuntu:logs` | `npm run wsl:logs` | `npm run docker:logs` |
| **Stop All Services** | `npm run ubuntu:down` | `npm run wsl:down` | `npm run docker:down` |

---

## Architecture & Services Overview

| Service | Compose Profile | Default Port | Purpose |
| --- | --- | --- | --- |
| `web-service` (`website/`) | **default (Core)** | `3000` (internal) | Next.js 16 HRMS Web App, REST API, OAuth 2.0 Provider |
| `nginx` | **default (Core)** | `80`, `443` | HTTPS reverse proxy, TLS 1.2/1.3, OWASP headers, 30MB uploads |
| `postgres` | **default (Core)** | `5432` (internal) | PostgreSQL 16 primary database |
| `redis` | **default (Core)** | `6379` (internal) | Caching, JWT/session revocation, rate limiting, SSE pub/sub |
| `minio` + `minio-init` | **default (Core)** | `9000` (int), `127.0.0.1:9001` | Private S3 object storage (`cgr.dev/chainguard/minio`) |
| `opensearch` | **default (Core)** | `9200` (internal) | RBAC & company/department-scoped global search |
| `adminer` | `tools` | `127.0.0.1:8080` | Web UI for inspecting PostgreSQL |
| `qdrant` | `ai` | `6333` (internal) | Vector DB for company-scoped RAG document analysis |
| `mcp-server` (`mcp-server/`) | `ai` | `8000` (internal) | Python MCP (24 HR tools) + LangGraph 4-Agent + RAG server |
| `chatbot-ui` (`chatbot-ui/`) | `ai` | `127.0.0.1:3001` | Claude-style Next.js 16 AI workspace (Super Admin & Admin only) |
| `mobile/` | Local / EAS | Expo | React Native / Expo employee mobile app |

---

## Prerequisites

- **Docker Engine + Docker Compose v2** (on Windows: Docker via WSL2)
- **Bun ≥ 1.1** (or Node.js ≥ 20.9) for local scripts / mobile development
- **TLS Certificate** for Nginx (`website/certs/server.crt` and `website/certs/server.key`)
  - For local/LAN testing, generate a self-signed or `mkcert` cert:
    ```bash
    mkdir -p website/certs
    openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
      -keyout website/certs/server.key \
      -out website/certs/server.crt \
      -subj "/CN=localhost"
    ```

---

## Part 1: Standalone Website Setup (Core HR System Only)

Use this mode when you only want the HRMS web application + database + Redis + MinIO + OpenSearch + Nginx.

### 1. Generate All Secrets, `.env` Files & TLS Certificates

```bash
npm run system:setup
```
This automatically generates strong cryptographic passwords & secrets (`POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `MINIO_ROOT_PASSWORD`, `OPENSEARCH_PASSWORD`, `AUTH_SECRET`, `MCP_OAUTH_SECRET`, `AI_ENCRYPTION_KEY`, `QDRANT_API_KEY`, `MCP_OAUTH_CLIENT_SECRET`), syncs root `.env`, `website/.env`, and `mcp-server/.env`, and creates self-signed TLS certs in `website/certs/`.

### 2. Build & Start the Standalone Core Stack

```bash
# Ubuntu / Linux Host
npm run ubuntu:build
npm run ubuntu:up

# Windows Host (WSL2 Docker)
npm run wsl:build
npm run wsl:up
```

Check container status & health:
```bash
npm run ubuntu:status   # or: npm run wsl:status
curl -k https://localhost/api/health
```

### 3. Initialize Database Schema, Seed Data & OpenSearch Index

```bash
# Ubuntu / Linux Host
npm run ubuntu:init-db

# Windows Host (WSL2 Docker)
npm run wsl:init-db
```

Open **https://localhost** in your browser.

### 4. Optional: Enable Adminer DB Management UI

Access Adminer locally at **http://127.0.0.1:8080** (`System: PostgreSQL`, `Server: postgres`, credentials from `.env`) when running with `--profile tools` (included automatically in `ubuntu:up:all` / `wsl:up:all`).

---

## Part 2: Full-Stack Setup (All Services Including Mobile & AI Chatbot)

### A. Enable & Connect the Optional AI Stack (`qdrant` + `mcp-server` + `chatbot-ui`)

1. **Enable MCP & Issue OAuth Secret from HRMS Website:**
   - Log in to **https://localhost** as `SUPER_ADMIN` (`superadmin@hrms.local`).
   - Go to **Dashboard → Settings → AI / MCP**.
   - Toggle **MCP AI Chatbot Integration** to **Active (Enabled)** and click **Save**.
   - Click **Issue / Rotate MCP OAuth Secret** and paste the generated secret (`hrms_mcp_...`) into `MCP_OAUTH_CLIENT_SECRET` in root `.env` (and `OAUTH_CLIENT_SECRET` in `mcp-server/.env`).
2. **Build & Start All Services (Core + Adminer + Qdrant + MCP Server + Chatbot UI):**
   ```bash
   # Ubuntu / Linux Host
   npm run ubuntu:build:all
   npm run ubuntu:up:all

   # Windows Host (WSL2 Docker)
   npm run wsl:build:all
   npm run wsl:up:all
   ```
3. **Configure AI Models & Sync RAG Documents:**
   - Open **http://127.0.0.1:3001** (only `SUPER_ADMIN` and `ADMIN` accounts are permitted).
   - Click **Settings (⚙)** in the bottom-left sidebar:
     - **AI Models → Online:** Choose `OpenAI`, `Google Gemini`, `Anthropic`, or `Custom`, enter your API key, LLM model, and Embedding model, then click **Test Connection**.
     - **AI Models → Offline:** Enter your local LLM & Embedding server URLs (Ollama, vLLM, or HuggingFace FastAPI — copyable setup snippets are built right into the Settings panel).
     - **Web Search:** Uses **Provider-Native Server-Side Web Search** automatically for OpenAI/Gemini/Anthropic, or DuckDuckGo/SearXNG/Disabled for offline models.
     - **Qdrant RAG:** Click **Sync HRMS Documents to Qdrant** to index MinIO HR PDFs/DOCX/TXT files with company isolation.
   - To put the AI Chatbot into **Maintenance Mode** at any time without affecting the HRMS website, toggle **AI / MCP → Off** in Website Settings.

---

### B. Mobile App Setup (`mobile/`)

```bash
cd mobile
bun install
```

Create `mobile/.env` (optional for default server URL):
```env
EXPO_PUBLIC_API_URL=https://your-hrms-domain.com
```

Run in development:
```bash
bun run start        # Expo dev server
bun run android      # Build/run on Android
bun run ios          # Build/run on iOS
```

> **Offline Logout & Auth:** Mobile uses 30-minute access tokens paired with 30-day rotating refresh tokens (`POST /api/auth/refresh`, stored in `expo-secure-store`). Logout clears local credentials and navigates to `/login` instantaneously even when offline.

---

## Part 3: Local Development Without Docker (Optional)

If you prefer running Next.js directly on your host while keeping PostgreSQL/Redis/MinIO/OpenSearch in Docker:

```bash
# 1. Start only backing infrastructure containers
docker compose up -d postgres redis minio minio-init opensearch

# 2. Configure website/.env (copy from website/.env.example) and run:
cd website
bun install
bun run db:setup
bun run search:reindex
bun run dev
```

---

## Demo Accounts (Seeded Data)

| Role | Email | Password | Data Scope |
| --- | --- | --- | --- |
| `SUPER_ADMIN` | `superadmin@hrms.local` | `Super@123` | All companies + sidebar selector (Parent → Parent+Children; Child → Child only) |
| `ADMIN` | `admin@hrms.local` | `Admin@123` | Own company subtree only (fail-closed if unlinked) |
| `HR` | `su.su@hrms.local` | `Hr@123456` | Own company subtree only |
| `MANAGER` | `kyaw.myint@hrms.local` | `Emp@123456` | Own department only |
| `EMPLOYEE` | `user@hrms.local` | `User@123` | Own department / own personal records |

> **Production Warning:** Change or remove all seeded demo accounts before going live.

---

## Verification & Automated Tests

```bash
npm run test:website   # Website OWASP security, JWT, upload magic-byte, RBAC, 3-tier scope & payroll tests
npm run test:mcp       # MCP Server OWASP LLM, SSRF, PII redaction, LangGraph routing & tool tests
npm run test:mobile    # Mobile TypeScript check
npm run test:chatbot   # Chatbot UI TypeScript check
```

---

## Part 4: 3-Machine Kubernetes (`k3s`) Production Deployment (Step-by-Step)

This setup spreads the entire HRMS stack (Website + PostgreSQL + Redis + MinIO + OpenSearch + Qdrant + MCP Server + AI Chatbot UI) across **3 Ubuntu machines** using lightweight **k3s**, starting on **HTTP** and ready to switch to **HTTPS** anytime from Website Settings.

### Cluster Layout (3 Machines)

| Machine | Hostname Label (`hrms-role`) | Workloads Running Here |
| --- | --- | --- |
| **Machine 1 (Control Plane)** | `hrms-role=control-core` | k3s Server + Traefik Ingress (`80`/`443`), `postgres`, `redis`, `chatbot-ui`, `web-service` (Replica 1) |
| **Machine 2 (Worker Data)** | `hrms-role=worker-data` | `minio`, `opensearch`, `web-service` (Replica 2) |
| **Machine 3 (Worker AI)** | `hrms-role=worker-ai` | `mcp-server` (LangGraph + 24 HR tools), `qdrant` Vector DB |

---

### Step 1 — Install `k3s` on All 3 Ubuntu Machines

**On Machine 1 (Control Plane):**
```bash
curl -sfL https://get.k3s.io | sh -
# Copy the join token for Machines 2 & 3:
sudo cat /var/lib/rancher/k3s/server/node-token
# Allow your user to run kubectl without sudo:
mkdir -p ~/.kube && sudo cp /etc/rancher/k3s/k3s.yaml ~/.kube/config && sudo chown $USER:$USER ~/.kube/config
```

**On Machine 2 & Machine 3 (Workers — replace `<M1_IP>` and `<TOKEN>`):**
```bash
curl -sfL https://get.k3s.io | K3S_URL=https://<M1_IP>:6443 K3S_TOKEN=<TOKEN> sh -
```

**Label the 3 Nodes (run on Machine 1):**
```bash
kubectl get nodes
kubectl label node <machine-1-name> hrms-role=control-core --overwrite
kubectl label node <machine-2-name> hrms-role=worker-data --overwrite
kubectl label node <machine-3-name> hrms-role=worker-ai --overwrite
```

*(If running `kubectl` from your Windows laptop instead of Machine 1, copy `/etc/rancher/k3s/k3s.yaml` to `C:\Users\<You>\.kube\config` and replace `127.0.0.1` with `<M1_IP>`.)*

---

### Step 2 — Build & Push Docker Images to GitHub Container Registry (`ghcr.io`)

1. Create a GitHub Classic PAT with `write:packages` + `read:packages` (see [docs/domain-registry-setup.md](docs/domain-registry-setup.md)).
2. Log in & push all 3 app images (`hrms-web`, `hrms-mcp`, `hrms-chatbot-ui`):

```bash
export CR_PAT=ghp_your_token_here
export GITHUB_USER=Jayyy-mark
echo $CR_PAT | docker login ghcr.io -u $GITHUB_USER --password-stdin

# Build & push all 3 images in one command:
npm run k8s:build-push
```

> **Note:** If you push to a different GitHub username than `jayyy-mark`, update the `image:` lines in `k8s/web-service.yaml`, `k8s/init-job.yaml`, `k8s/mcp-server.yaml`, and `k8s/chatbot-ui.yaml` (or pass `--registry ghcr.io/<your-user>`).

---

### Step 3 — Configure `.env` & One-Command Deploy (Auto DB + Auto OAuth 2.0)

1. Put your `GEMINI_API_KEY=...` in root `.env` (optional, can also be set later in Chatbot Settings).
2. Run **one command** to generate strong secrets, push `hrms-secrets` + `ghcr-secret` into Kubernetes, deploy all pods/PVCs across your 3 machines, initialize PostgreSQL & OpenSearch, **and automatically provision + verify OAuth 2.0 for the MCP AI Chatbot**:

```bash
npm run k8s:deploy
```

Check all 3 machines, pods, and Ingress routes:
```bash
npm run k8s:status
```

### Step 4 — Open Your Apps (HTTP Mode)

- **Main HRMS Website:** `http://<M1_IP>` (routed by Traefik Ingress on port 80)
- **MCP AI Chatbot UI:** `http://<M1_IP>:30001` (or `http://ai.hrms.local` if mapped in `/etc/hosts` or DNS)
- **Check / Test OAuth inside Website UI:**
  1. Log in as `SUPER_ADMIN` (`superadmin@hrms.local` / `Super@123`).
  2. Go to **Settings → AI / MCP** and click **Test OAuth Setup** — it should report **Active · 25 scopes**.
  3. Toggle **MCP AI Chatbot Integration** to **Active (Enabled)** and click **Save** (or `npm run k8s:deploy` already enables it automatically!).

> **OAuth Troubleshooting in 1 Command:** If you ever rotate `MCP_OAUTH_CLIENT_SECRET` or hit an HTTP 401 OAuth error from the AI chatbot, run:
> ```bash
> npm run k8s:sync-oauth
> ```
> This syncs `hrms-secrets` → PostgreSQL `OAuthClient`, verifies `POST /api/oauth/token` returns `HTTP 200 OK`, and restarts `mcp-server`.

---

### Step 5 — Switching From HTTP (Current) to HTTPS (Later)

By default, the app starts in **HTTP mode** (`appProtocol: "http"`, `COOKIE_SECURE: "false"`) so logins and cookies work over plain LAN IPs without TLS errors. When you add a domain + TLS certificate later:

1. In the Website UI: **Settings → Security → Transport Protocol**, select **HTTPS (`https://`)**, set your `Public Base URL` (e.g. `https://hrms.yourcompany.com`), and click **Save**.
2. Update the Kubernetes `ConfigMap` and apply the TLS Ingress:
   ```bash
   kubectl -n hrms create secret tls hrms-tls --cert=website/certs/server.crt --key=website/certs/server.key
   kubectl -n hrms patch configmap hrms-config --type merge -p '{"data":{"APP_PROTOCOL":"https","COOKIE_SECURE":"true"}}'
   # Edit hosts in k8s/ingress-https.yaml first, then apply:
   kubectl apply -f k8s/ingress-https.yaml
   kubectl -n hrms rollout restart deploy/web-service
   ```

---

## Docker Swarm Production Deployment

Swarm stack files are located in `website/Docker/orchestration/`:
- Production (3 replicas, rolling updates, rollback on failure, `/api/health` check): `website/Docker/orchestration/docker-swarm.pd.yml`
- Development: `website/Docker/orchestration/docker-swarm.dev.yml`

```bash
docker build -t gtl-hrms-web:1.0.0 ./website
docker stack deploy -c website/Docker/orchestration/docker-swarm.pd.yml hrms
```

---

## Useful Operations Commands

| Action | Command |
| --- | --- |
| Start standalone website | `docker compose up -d` |
| Start all services (Core + Adminer + AI) | `docker compose --profile tools --profile ai up -d` |
| Rebuild after code changes | `docker compose up -d --build` |
| View live logs | `docker compose logs -f web-service` |
| Reindex OpenSearch global search | `docker compose exec web-service bun scripts/reindex-search.ts` |
| Check health status | `curl -k https://localhost/api/health` |
| Stop all containers (keep volumes) | `docker compose --profile tools --profile ai down` |
