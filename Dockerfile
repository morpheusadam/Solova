# ---- base: Debian slim + OpenSSL (Prisma picks its engine from the libssl it finds) ----
FROM node:22-slim AS base
RUN apt-get update -y \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app

# ---- deps: install node_modules with the lockfile ----
FROM base AS deps
RUN corepack enable pnpm
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

# ---- build: prisma client + next standalone ----
FROM base AS build
RUN corepack enable pnpm
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1 CI=true SKIP_ENV_VALIDATION=1
RUN pnpm prisma generate && pnpm build

# ---- runtime ----
# Standalone Next output plus the Prisma CLI (pinned to the lockfile's version)
# so `prisma migrate deploy` runs on every boot before the server starts.
FROM base AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN npm install -g prisma@6.19.3 && npm cache clean --force
# Headless Chromium prints quotations, invoices and contracts to PDF.
RUN apt-get update -y \
 && apt-get install -y --no-install-recommends chromium \
 && rm -rf /var/lib/apt/lists/*
ENV CHROMIUM_PATH=/usr/bin/chromium
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/prisma/schema ./prisma/schema
COPY scripts/start.sh ./start.sh
RUN mkdir -p /data/uploads
EXPOSE 3000
CMD ["sh", "./start.sh"]
