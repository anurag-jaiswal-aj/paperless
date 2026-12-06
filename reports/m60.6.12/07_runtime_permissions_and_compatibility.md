# M60.6.12 — Runtime Permissions and Compatibility

- **Ownership**: All `/app/migrations` and `/app/src/migrations` entries are owned by `1000:1000` (`node:node`), matching `USER node` in `server/Dockerfile` and `user: "1000:1000"` in `docker-compose.staging.yml`.
- **Permissions**: Directories `0o755`, files `0o644` — readable by `node` under `read_only: true` container rootfs, with no unnecessary write permissions.
- **Path compatibility**: `schemaCompatibilityGate.js` resolves `../../migrations` relative to `/app/src/migrations` -> `/app/migrations`, and `000001_baseline_indexes.mjs` imports `../src/migrations/indexMigrationHelper.js`. Both paths exist in `/app`.
