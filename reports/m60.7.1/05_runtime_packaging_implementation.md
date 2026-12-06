# M60.7.1 — Runtime Packaging Implementation

- Added `COPY --from=builder --chown=node:node /app/scripts ./scripts` to `server/Dockerfile` immediately after `COPY --from=builder --chown=node:node /app/migrations ./migrations` (preserving `USER node` and `1000:1000` ownership).
