# M60.6.6 — Route Registration & Middleware Audit

- Workspace `server/src/server.js:364` mounts `/api/admin/quiescence` before `quiescenceGate`.
- **Runtime Check**: `docker compose --env-file .env.staging exec -T server grep -n "quiescence" /app/src/server.js` returned **0 matches**. The running `paperless-server` container image predates `/api/admin/quiescence`.
