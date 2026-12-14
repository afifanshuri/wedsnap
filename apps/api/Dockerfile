# syntax=docker/dockerfile:1

# -----------------------------------------------------------------------------
# Stage 1: Build @wedsnap/shared and @wedsnap/api
# -----------------------------------------------------------------------------
FROM node:22-alpine AS builder
WORKDIR /app

# Copy workspace manifests first for optimal Docker layer caching
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

# Install only dependencies required for @wedsnap/shared and @wedsnap/api
RUN npm ci --workspace=@wedsnap/shared --workspace=@wedsnap/api --include-workspace-root

# Copy source files and TypeScript configs
COPY packages/shared/tsconfig.json ./packages/shared/
COPY packages/shared/src ./packages/shared/src
COPY apps/api/tsconfig.json ./apps/api/
COPY apps/api/src ./apps/api/src

# Compile shared package first, then API
RUN npm run build -w @wedsnap/shared && npm run build -w @wedsnap/api

# -----------------------------------------------------------------------------
# Stage 2: Minimal production runtime image
# -----------------------------------------------------------------------------
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=4000

# Create non-root user for container security
RUN addgroup -S wedsnap && adduser -S wedsnap -G wedsnap

# Install production-only dependencies for @wedsnap/shared and @wedsnap/api
COPY package.json package-lock.json ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/

RUN npm ci --omit=dev --workspace=@wedsnap/shared --workspace=@wedsnap/api --include-workspace-root \
  && npm cache clean --force

# Copy compiled artifacts from builder stage
COPY --from=builder --chown=wedsnap:wedsnap /app/packages/shared/dist ./packages/shared/dist
COPY --from=builder --chown=wedsnap:wedsnap /app/apps/api/dist ./apps/api/dist

USER wedsnap

EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider "http://127.0.0.1:${PORT:-4000}/health" || exit 1

CMD ["node", "apps/api/dist/server.js"]
