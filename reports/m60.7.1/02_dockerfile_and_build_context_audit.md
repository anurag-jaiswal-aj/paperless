# M60.7.1 — Dockerfile and Build Context Audit

- `server/.dockerignore` does not exclude `scripts/`.
- `server/Dockerfile` builder stage copies `scripts/` via `COPY . .` into `/app/scripts`, but the runtime stage omitted `COPY --from=builder --chown=node:node /app/scripts ./scripts`.
