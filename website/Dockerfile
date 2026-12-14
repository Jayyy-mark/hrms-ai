# ============================
# Stage 1: Base Environment
# ============================
FROM oven/bun:1-alpine AS base
WORKDIR /app

# ============================
# Stage 2: Install Dependencies
# ============================
FROM base AS deps
COPY package.json bun.lock ./
COPY prisma ./prisma
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --frozen-lockfile --network-concurrency=8

# ============================
# Stage 3: Build Application
# ============================
FROM base AS builder
ENV NODE_OPTIONS="--max-old-space-size=2048"
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN bun x prisma generate && bun x tsc --noEmit && SKIP_NEXT_TYPECHECK=1 bun run build

# ============================
# Stage 4: Production Runtime
# ============================
FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN addgroup -S hrms && adduser -S hrms -G hrms

COPY --from=builder --chown=hrms:hrms /app/.next/standalone ./
COPY --from=builder --chown=hrms:hrms /app/.next/static ./.next/static
COPY --from=builder --chown=hrms:hrms /app/public ./public
COPY --from=builder --chown=hrms:hrms /app/prisma ./prisma
COPY --from=builder --chown=hrms:hrms /app/scripts ./scripts
COPY --from=builder --chown=hrms:hrms /app/src/lib ./src/lib
COPY --from=deps --chown=hrms:hrms /app/node_modules/bcryptjs ./node_modules/bcryptjs

USER hrms
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["bun", "server.js"]
