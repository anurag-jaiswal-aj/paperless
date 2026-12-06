# M60.7.1-DEPLOY-PREFLIGHT — Runtime Packaging Verification

- `server/Dockerfile` includes `COPY --from=builder --chown=node:node /app/scripts ./scripts` alongside `src/`, `migrations/`, and `USER node`.
- M60.7.1 tests passed `69/69` (exit `0`).
