# M60.7.1 — Closeout and Authorization Boundary

**M60.7.1 — PASS: Migration CLI runtime packaging fixed and locally verified.**

- **Root cause of `MODULE_NOT_FOUND`**: `server/Dockerfile` omitted `/app/scripts` from the final runtime stage.
- **Dockerfile correction**: Added `COPY --from=builder --chown=node:node /app/scripts ./scripts` to `server/Dockerfile`.
- **Tests**: `69/69` passed (`dockerNetworkConnectivity.test.js` 48/48, `schemaCompatibilityGate.test.js` 6/6, `indexMigration.test.js` 3/3, `migrationFramework.test.js` 12/12, exit `0`).
- **Agent D**: `PASS`.
- **Staging state**: `paperless-server`, `mongo`, `minio` `running healthy`; `migrations: 0, locks: 0, users: 1, forms: 1, questions: 3, responses: 1`.

## Next Authorization Required (Server Rebuild Only)
```text
Authorize M60.7.1-deploy: rebuild and recreate only the staging server container using current repository source, with Compose --no-deps.
```
