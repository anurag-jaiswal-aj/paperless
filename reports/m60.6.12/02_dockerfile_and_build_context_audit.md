# M60.6.12 — Dockerfile and Build Context Audit (Agent A)

- **Compose build context**: `./server` (`docker-compose.staging.yml`), using `server/Dockerfile` and `server/.dockerignore`.
- **`server/.dockerignore`**: excludes `node_modules`, `.env`, `.env.*`, `coverage`, `.git`, `.DS_Store`, `*.log`, `npm-debug.log*`, `vitest.config.js`. `migrations/` is **not** excluded.
- **Builder stage**: `node:20-alpine@sha256:fb4cd12c85ee03686f6af5362a0b0d56d50c58a04632e6c0fb8363f609372293`, `npm ci --omit=dev`, `COPY . .`.
- **Runtime stage**: `WORKDIR /app`, copies `package*.json`, `node_modules`, `src`, and `migrations` with `--chown=node:node`, runs as `USER node` (`1000:1000`), `EXPOSE 5000`, `CMD ["node", "src/server.js"]`.
- **Conclusion**: No runtime dependency is builder-only; `/app/migrations` is the only directory that was missing and is now copied.
