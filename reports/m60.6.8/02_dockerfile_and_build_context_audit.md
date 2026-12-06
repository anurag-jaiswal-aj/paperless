# M60.6.8 — Dockerfile and Build Context Audit (Agent A)

## Staging Compose Configuration (`docker-compose.staging.yml`)
- Lines 86–90:
  - `server` service (`container_name: paperless-server-staging`) builds from `context: ./server` using `./server/Dockerfile` (no `dockerfile`, `target`, or `args` overrides).
- Line 100: `user: "1000:1000"`.

## Server Dockerfile (`server/Dockerfile`)
- **Builder stage** (lines 1–5):
  - `FROM node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293 AS builder`
  - `WORKDIR /app`
  - `COPY package*.json ./`
  - `RUN npm ci --omit=dev`
  - `COPY . .`
- **Runtime stage** (lines 7–14):
  - `FROM node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`
  - `WORKDIR /app`
  - `COPY --from=builder --chown=node:node /app/package*.json ./`
  - `COPY --from=builder --chown=node:node /app/node_modules ./node_modules`
  - `COPY --from=builder --chown=node:node /app/src ./src`
  - `USER node` (UID/GID `1000:1000`)
  - `EXPOSE 5000`
  - `CMD ["node", "src/server.js"]`

## Ignore Rules (`server/.dockerignore`)
- Excludes: `node_modules`, `.env`, `.env.*`, `coverage`, `.git`, `.DS_Store`, `*.log`, `npm-debug.log*`, `vitest.config.js`.
- `server/migrations` is **not** ignored and enters the `builder` stage via `COPY . .`.

## Finding
- The final runtime stage only copies `package*.json`, `node_modules`, and `src` from `builder`, omitting `/app/migrations` (and `/app/scripts`).
