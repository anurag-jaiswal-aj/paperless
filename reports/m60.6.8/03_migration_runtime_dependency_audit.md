# M60.6.8 — Migration Runtime Dependency Audit

## Repository Migration Layout
- `server/migrations/` contains:
  - `000001_baseline_indexes.mjs`
  - `README.md`
- `server/scripts/` contains:
  - `migrate.js` (migration CLI)

## Runtime Path & Dependency Resolution
- `server/src/migrations/migrationRegistry.js` (`discoverMigrations(migrationsDir)`):
  - Reads `migrationsDir` (`/app/migrations` in the container).
  - Filters `.mjs` files matching `/^(\d{6})_([a-z0-9_]+)\.mjs$/`, computes SHA-256 checksums, and dynamically `import()`s each file.
- `server/migrations/000001_baseline_indexes.mjs` (line 1):
  - `import { ensureCollectionIndex } from '../src/migrations/indexMigrationHelper.js';`
  - Requires `/app/migrations` to be a sibling of `/app/src` under `/app`.

## Non-Root User & Permissions
- `server/Dockerfile` runs as `USER node` (UID/GID `1000:1000`), matching `user: "1000:1000"` in `docker-compose.staging.yml`.
- Copied directories must use `--chown=node:node`.
