FROM oven/bun:1-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json bun.lock* ./
RUN --mount=type=cache,target=/root/.bun/install/cache \
    bun install --network-concurrency=8

FROM deps AS builder
ENV NODE_OPTIONS="--max-old-space-size=2048"
COPY . .
RUN bun x tsc --noEmit && SKIP_NEXT_TYPECHECK=1 bun run build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=3001
ENV HOSTNAME=0.0.0.0

RUN addgroup -S hrms && adduser -S hrms -G hrms
COPY --from=builder --chown=hrms:hrms /app/.next/standalone ./
COPY --from=builder --chown=hrms:hrms /app/.next/static ./.next/static

USER hrms
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --start-period=30s --retries=3 \
  CMD bun -e "fetch('http://127.0.0.1:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["bun", "server.js"]
