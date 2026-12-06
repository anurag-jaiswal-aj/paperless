# Paperless Self-Hosting & Operations Runbook

This runbook covers deploying, operating, backing up, upgrading, and troubleshooting a self-hosted Paperless instance using Docker Compose.

---

## 1. Installation

### Prerequisites
- Docker Engine 24+ and Docker Compose v2 (`docker compose version`)
- `openssl` (for secret generation)
- A reverse proxy (Caddy, Nginx, or Traefik) with TLS certificates for production deployments

### Initial Setup
1. Clone the repository and enter the project root:
   ```bash
   git clone <repository-url>
   cd paperless
   ```
2. Create your environment file from the template:
   ```bash
   cp .env.example .env
   ```
3. Generate strong secrets for every sensitive variable (see [Required Environment Variables](#2-required-environment-variables)):
   ```bash
   openssl rand -hex 32
   ```
4. Start the stack in detached mode:
   ```bash
   docker compose up -d
   ```
5. Verify the stack is healthy and ready:
   ```bash
   curl -fsS http://localhost:8080/api/health/ready
   ```

---

## 2. Required Environment Variables

Configure these in `.env` before starting the stack:

| Variable | Purpose | Notes |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode | Set to `production` for self-hosted deployments |
| `PORT` | Host HTTP port | Defaults to `8080` (internal `server` listens on `5000`) |
| `FRONTEND_URL` | Public frontend URL | Used for CORS, links, and cookie settings (e.g. `https://forms.example.com`) |
| `TRUSTED_ORIGINS` | Allowed CORS origins | Comma-separated list matching `FRONTEND_URL` |
| `MONGO_URI` | MongoDB connection string | Must point to a replica set (e.g. `mongodb://.../?replicaSet=rs0`) |
| `JWT_SECRET` | Access token signing key | Generate with `openssl rand -hex 32` |
| `JWT_REFRESH_SECRET` | Refresh token signing key | Generate a distinct value with `openssl rand -hex 32` |
| `S3_ENDPOINT` | Object storage endpoint | Points to `http://minio:9000` in Compose |
| `S3_BUCKET` | Bucket name for uploads | Created automatically by `minio-init` |
| `S3_ACCESS_KEY_ID` | Object storage access key | Must match MinIO credentials (`MINIO_ROOT_USER`) |
| `S3_SECRET_ACCESS_KEY` | Object storage secret key | Generate with `openssl rand -hex 32` (`MINIO_ROOT_PASSWORD`) |
| `API_BASE_URL` | Internal API URL for `backup` | Defaults to `http://server:5000` in Compose |
| `MINIO_ALIAS` | MinIO client (`mc`) alias | Defaults to `paperless` in Compose |
| `MINIO_BUCKET` | Backup target bucket | Defaults to `${S3_BUCKET}` in Compose |
| `MC_CONFIG_DIR` | MinIO client (`mc`) config directory | Set to `/tmp/mc-config` (`tmpfs`-backed) in Compose |
| `BACKUP_DIR` | Backup spool directory | Set to `/backup/spool` (`backup_spool` volume) in Compose |
| `OPENAI_API_KEY` | AI features (optional) | Required only if AI form generation/insights are enabled |

> [!WARNING]
> Never reuse `.env.example` placeholder values in production. Every secret (`JWT_SECRET`, `JWT_REFRESH_SECRET`, database passwords, and MinIO credentials) must be uniquely generated.

---

## 3. Secret Rotation

### Rotating `JWT_SECRET` and `JWT_REFRESH_SECRET`
1. Generate new secrets with `openssl rand -hex 32`.
2. Update `JWT_SECRET` and `JWT_REFRESH_SECRET` in `.env`.
3. Recreate the `server` container:
   ```bash
   docker compose up -d --force-recreate server
   ```
4. **Impact:** Existing access tokens and refresh tokens signed with the old secrets will be invalidated immediately, requiring users to sign in again.

### Rotating MongoDB or MinIO Credentials
1. Update the user password inside MongoDB (`db.changeUserPassword(...)`) or MinIO (`mc admin user ...`) first, or update root credentials during a maintenance window.
2. Update `.env` with the new credentials.
3. Recreate dependent services (`server`, `backup`, `minio-init`).

---

## 4. MongoDB + MinIO Persistence

Paperless stores structured data (users, forms, responses, refresh tokens, storage journal) in **MongoDB** and uploaded files in **MinIO** (S3-compatible object storage).

In `docker-compose.yml`, persistence is backed by three named Docker volumes:
- `mongo_data` — MongoDB replica set data files
- `minio_data` — MinIO object storage data
- `backup_spool` — Local staging directory for coordinated backups

> [!IMPORTANT]
> Paperless requires MongoDB 7.0+ running as a **replica set** to support multi-document ACID transactions and Domain 9 quiescence drain verification (`currentOp` with `clusterMonitor` role on `admin`).

Back up the underlying Docker volumes or use the coordinated backup workflow below; never delete `mongo_data` or `minio_data` without a verified backup.

---

## 5. Coordinated Backup & Restore

### Consistency Model (Important)
**MongoDB and MinIO do not share an atomic distributed transaction.** A file upload can exist in MinIO while its corresponding MongoDB metadata is still in flight, or vice versa.

To achieve a consistent point-in-time snapshot across both stores, Paperless uses **application quiescence** combined with `backup.mjs` and `restore.mjs`:
1. **Quiescence:** The `server` enters a drained/quiescent state so no in-flight multi-document MongoDB transactions or new upload mutations are active.
2. **`backup.mjs`:** Captures the MongoDB dump and the MinIO bucket state into `backup_spool` while the system is quiescent, recording a coordinated manifest.
3. **`restore.mjs`:** Restores both the MongoDB dump and the MinIO objects from a coordinated backup archive.

### Runtime Storage & Security Contract (`backup` Service)
The `backup` service runs as non-root UID/GID `10001:10001` with `read_only: true` on the root filesystem, `cap_drop: [ALL]`, and `no-new-privileges:true`. Storage responsibilities are strictly separated:
- **Persistent backup artifact storage (`backup_spool` → `/backup/spool`):** Named Docker volume mounted at `BACKUP_DIR=/backup/spool` for coordinated backup archives and manifests.
- **Temporary working storage (`tmpfs` → `/tmp`):** Ephemeral `tmpfs` mount (`mode=1777,size=128M`) for transient scratch files.
- **`MC_CONFIG_DIR` (`/tmp/mc-config`):** Explicitly set to a writable `tmpfs`-backed path under `/tmp` so the MinIO client (`mc`) can store alias/configuration state without making the root filesystem writable.
- **Restore target data (`mongo_data` & `minio_data`):** Live application data stores targeted by `restore.mjs` (`--target-mongo-uri`, `--target-s3-bucket`) while `server` and `client` are stopped.

### Running a Backup
1. Verify prerequisites: `server` is ready (`GET /api/health/ready` returns HTTP 200), and `backup` has `API_BASE_URL`, `MONGO_URI`, `MINIO_ALIAS`, `MC_HOST_<alias>`, `MINIO_BUCKET`, `BACKUP_DIR`, `MC_CONFIG_DIR`, and `BACKUP_INTERNAL_TOKEN` (or `ADMIN_TOKEN`).
2. Execute `backup.mjs`:
   ```bash
   docker compose exec -e MINIO_BUCKET=<bucket> backup node /backup/scripts/backup.mjs
   ```
3. Verify the resulting backup directory under `/backup/spool/` contains:
   - `mongo/<sourceDb>/*.bson` (MongoDB dump)
   - `objects/` (MinIO object mirror)
   - `manifest.json` (SHA-256 checksums for all files)
   - `BACKUP_COMPLETE.json` (completion marker with `manifestSha256`)
   - A directory lacking `BACKUP_COMPLETE.json` is an **incomplete/partial backup** and must not be treated as valid.

> [!NOTE]
> **Verification Status (M36):**
> - M36 demonstrated end-to-end backup, cross-database MongoDB restore, MinIO object restore, and SHA-256 verification against a disposable staging stack using synthetic data.
> - Live production DR and zero-downtime upgrade/rollback remain unvalidated; operators should test procedures in a disposable staging environment before relying on them in production.

### Running a Restore

> [!WARNING]
> **Destructive Operation:** `restore.mjs` runs `mongorestore --drop` against the explicitly selected target database and `mc mirror --overwrite` against the target bucket. Verify `--target-mongo-uri` and `--target-s3-bucket` carefully—the source database and bucket are not automatically protected if you supply an incorrect target.

1. Stop `server` and `client` to prevent writes during restore:
   ```bash
   docker compose stop server client
   ```
2. Run `restore.mjs` against the verified backup directory:
   ```bash
   docker compose exec backup node /backup/scripts/restore.mjs \
     --confirm-restore=YES \
     --target-dir=/backup/spool/<backup-id> \
     --target-mongo-uri=mongodb://mongo:27017/<target_db> \
     --target-s3-bucket=<target_bucket>
   ```
   - `restore.mjs` validates `manifest.json` SHA-256 checksums and symlink containment before any destructive command.
   - `restore.mjs` strips `/<target_db>` from the `--uri` passed to `mongorestore` and passes `--nsInclude=<source_db>.* --nsFrom=<source_db>.* --nsTo=<target_db>.*` so collections are remapped into `<target_db>`. It fails closed if `mongorestore` reports `0 document(s) restored successfully`.
3. **Post-Restore Verification Checklist:**
   - Confirm `restore.mjs` exited `0` (`Restore completed successfully (<N> files verified).`).
   - Confirm target MongoDB collections (`users`, `forms`, `responses`, etc.) contain expected record counts and valid `ownerId`/`formId` relationships.
   - Confirm target MinIO objects exist with expected byte sizes and SHA-256 checksums.
   - Confirm source database and bucket (if separate from target) remain unchanged.
4. Start the application services and verify readiness:
   ```bash
   docker compose up -d server client
   curl -fsS http://localhost:8080/api/health/ready
   ```

### Staging Teardown Guidance
- `docker compose down` (without `-v`) stops and removes containers and networks while preserving named volumes (`backup_spool`, `minio_data`, `mongo_data`).
- Volume existence after teardown does not independently prove data content integrity; verify data before tearing down.
- `docker compose down -v`, `docker volume rm`, and `docker system prune` are destructive and permanently delete persistent data.

### Local Backup Retention & Pruning (`prune.mjs`)
- `backup/scripts/prune.mjs` evaluates backup directories under `--backup-root=<path>` and **defaults to dry-run** (no files deleted).
- Pass `--apply` to delete eligible old `VALID_COMPLETED` backups beyond `--keep-min=2` (minimum `2`) and expired `INCOMPLETE` directories older than `--orphan-ttl-hours=24`.
- Recent directories without `BACKUP_COMPLETE.json` (`IN_FLIGHT`), `INVALID` backups, and `SYMLINKED` entries are never deleted.
- **Example (dry-run, using a temporary directory):**
  ```bash
  node /backup/scripts/prune.mjs --backup-root=/tmp/example-backups --keep-min=2 --orphan-ttl-hours=24
  ```
- **Warning:** Local retention frees disk space on `backup_spool` only; it does **not** protect against host/disk loss. Off-host replication is available via `backup/scripts/replicate.mjs` (see below).

### Off-Host Replication & Remote Locking (`replicate.mjs`)
- **Remote Lock Modes (`REMOTE_LOCK_MODE` & `REMOTE_S3_PROVIDER`):**
  - `conditional-put-only` is the safe default for MinIO (`REMOTE_S3_PROVIDER=minio`) and unknown providers.
  - Lock acquisition uses conditional object creation (`PutObject` with `IfNoneMatch: '*'`) at `_locks/<backupId>.lock.json`.
  - Under `conditional-put-only`, locks are intentionally retained after both successful and failed executions (`DeleteObject` is never called unconditionally, and no read-then-delete fallback exists).
  - Reusing the same `backupId` fails closed with `LOCK_CONFLICT` (exit code `8`) until an operator resolves the retained lock. There is no automatic age-based abandoned-lock deletion.
- **Tested MinIO Compatibility Finding (M49.5):**
  - Live staging tests against the pinned MinIO image (`cgr.dev/chainguard/minio:latest@sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`) confirmed MinIO enforced `PutObject` `IfNoneMatch: '*'`, **but ignored `DeleteObject.IfMatch`** (deleting the lock despite a mismatched ETag).
  - Conditional deletion therefore cannot be relied upon for ownership-safe lock release on the tested MinIO provider. This finding is scoped to the tested MinIO implementation.
- **AWS S3 Mode & Trust Boundary (`s3-if-match`):**
  - `REMOTE_LOCK_MODE=s3-if-match` is restricted to `REMOTE_S3_PROVIDER=aws-s3` with an HTTPS non-local/non-MinIO endpoint.
  - `REMOTE_S3_PROVIDER=aws-s3` is an operator assertion, not cryptographic proof of provider identity. Live AWS S3 conditional-delete semantics have not been validated.
- **Cautious Operator Recovery for Retained Locks:**
  1. Identify the exact `backupId` and remote destination.
  2. Establish whether any backup or replication process may still be active.
  3. Verify the associated backup/replication result and logs.
  4. Inspect the exact lock object (`_locks/<backupId>.lock.json`) and its metadata.
  5. Resolve any uncertainty before considering manual intervention.
  6. Require an explicitly authorized operator decision before removing a retained lock.
  7. Never automatically delete a lock solely because it is old.
- **Verification Evidence & Deferred Test-Bucket Cleanup:**
  - Live staging MinIO validation (M49.10/M49.11) verified `IfNoneMatch: '*'` acquisition, `HTTP 412` contention, independent `backupId` acquisition, lock retention, interrupted/backdated lock conflict behavior, synthetic replication (`REPLICATION_VERIFIED`), same-ID retry rejection (`LOCK_CONFLICT`), and forensic SHA-256 verification of the completion marker, manifest, and payload artifacts. Unit tests in `server/src/services/replicateTooling.test.js` use mocked S3 clients.
  - The staging test bucket `paperless-m49-lock-test` currently retains 15 expected objects totaling 1,794 bytes (6 M49.5 historical objects and 9 M49.10 objects, including all 5 M49.10 lock objects, with 0 unexpected objects). Cleanup is deferred and requires separate explicit authorization following the M49.11 cleanup manifest.

### Backup & Restore Troubleshooting
1. **`spawn mc ENOENT`:** Alpine's `minio-client` package installs `/usr/bin/mcli`. Ensure `backup/Dockerfile` symlinks `/usr/local/bin/mc -> /usr/bin/mcli`.
2. **Empty restore target despite `mongorestore` exit `0`:** `mongorestore` ignores the URI database path for directory dumps unless `--nsInclude=<source_db>.* --nsFrom=<source_db>.* --nsTo=<target_db>.*` is used without `/<target_db>` in `--uri`. Current `restore.mjs` handles this and fails closed on `0 document(s) restored successfully`.
3. **Incomplete backup (`BACKUP_COMPLETE.json` missing):** Do not restore from a partial directory. Investigate logs, fix the underlying error, and run a new backup into a fresh directory.
4. **Manifest or checksum mismatch (`MANIFEST_INVALID` / `CHECKSUM_MISMATCH`):** Stop immediately; do not bypass verification. Inspect for disk corruption or partial copy.
5. **Quiescence acquire/release failure:** Check `GET /api/health/ready` and `server` logs; if `release` failed, inspect quiescence state before resuming writes.

---

## 6. Upgrade & Rollback Procedures

### Upgrading
1. **Take a coordinated backup** before upgrading (see [Coordinated Backup & Restore](#5-coordinated-backup--restore)).
2. Pull the latest images or rebuild from the target tag/commit:
   ```bash
   git pull
   docker compose pull
   docker compose up -d --build
   ```
3. Verify `/api/health/ready` returns HTTP 200.

> [!NOTE]
> Image tags such as `:latest` are **mutable**—two pulls of `:latest` at different times can resolve to different digests. For reproducible production deployments, pin immutable image digests or release tags.

### Rollback
- **Code/image-only rollback (no schema or data migration):**
  1. Check out the previous git tag/commit or pin the previous image digest.
  2. Run `docker compose up -d --build` (or `docker compose up -d`).
  3. Verify `/api/health/ready`.
- **When rollback requires a DB backup restore:**
  If the upgraded version applied destructive schema changes, index changes, or data migrations that are incompatible with the previous version, you **must** stop `server`/`client` and restore both MongoDB and MinIO from the pre-upgrade coordinated backup using `restore.mjs` before starting the older application image.

---

## 7. Health & Readiness Checks

- **Readiness endpoint:** `GET /api/health/ready`
  Checks that the Express server is up and its required dependencies (MongoDB replica set, object storage) are reachable.
  ```bash
  curl -fsS http://localhost:8080/api/health/ready
  ```
- Use `/api/health/ready` for load balancer health checks, Docker healthchecks, and post-deploy verification.

---

## 8. Logs

Inspect container logs with Docker Compose:
```bash
# Follow all service logs
docker compose logs -f

# Follow backend API logs only
docker compose logs -f server

# View last 200 lines of backup sidecar logs
docker compose logs --tail=200 backup
```

---

## 9. Graceful Shutdown

When stopping or restarting the `server` container (`docker compose stop server` or `docker compose down`), Docker sends `SIGTERM` to allow in-flight HTTP requests to finish before the process exits.

> [!NOTE]
> Post-submission email notifications in `responseController.js` are dispatched on a **best-effort** basis via `setImmediate` after the HTTP response is sent. If the process terminates immediately after returning a response, queued `setImmediate` email dispatches may not complete.

---

## 10. Reverse Proxy & HTTPS

In production, never expose `server` (port `5000`) or `minio` (port `9000`/`9001`) directly to the public internet without TLS.

1. Place a reverse proxy (Caddy, Nginx, or Traefik) in front of the `client` and `server` services.
2. Terminate HTTPS/TLS at the proxy and forward `X-Forwarded-For` and `X-Forwarded-Proto: https` headers.
3. Route `/api/*` to `server:5000` and all other paths to `client`.
4. Ensure `FRONTEND_URL` and `TRUSTED_ORIGINS` in `.env` use `https://` matching your public domain so HttpOnly authentication cookies are set with `Secure` attributes.

## 11. Managed Index & Schema Migration Operations (M55)

Paperless supports an opt-in transition from implicit Mongoose index creation (`autoIndex: true`) to explicit migration-managed index creation (`autoIndex: false`) via `INDEX_MANAGEMENT_MODE`:

- `INDEX_MANAGEMENT_MODE=legacy` (default): Preserves existing Mongoose `autoIndex: true` behavior and honors `SCHEMA_COMPATIBILITY_MODE` (`legacy` by default, or `enforce`).
- `INDEX_MANAGEMENT_MODE=managed`:
  - Sets `autoIndex: false` in `connectDB` so Mongoose does not create indexes at startup.
  - Forces `SCHEMA_COMPATIBILITY_MODE=enforce` in the read-only startup compatibility gate.
  - Requires `000001_baseline_indexes` (and all discovered migrations) to be applied and checksum-valid in `schema_migrations` before the server starts.

> [!IMPORTANT]
> - Application startup **never** automatically executes migrations.
> - Application startup **never** automatically creates indexes when `INDEX_MANAGEMENT_MODE=managed`.
> - The startup schema compatibility gate (`checkSchemaCompatibility`) is strictly **read-only**.
> - Operators must **not** manually delete partial indexes or clear `schema_migration_locks` without following a verified recovery procedure.
> - Existing deployments must **not** enable `INDEX_MANAGEMENT_MODE=managed` until `000001_baseline_indexes` is confirmed applied and checksum-valid.

### Existing Installations (`legacy` -> `managed`)
1. **Take and verify backups**: Complete a coordinated MongoDB + MinIO backup (see Section 5) before running any migration.
2. **Inspect migration status and plan**:
   ```bash
   node server/scripts/migrate.js status --db-name=<name>
   node server/scripts/migrate.js plan --db-name=<name>
   ```
3. **Duplicate-data / index preflight**: `000001_baseline_indexes` inspects existing indexes for conflicts and checks for duplicate data on unique indexes before creating them. If duplicates exist, resolve them before re-running.
4. **Execute the baseline migration explicitly**:
   ```bash
   node server/scripts/migrate.js migrate --db-name=<name> --confirm-migrate
   ```
5. **Verify migration history and checksum**: Re-run `node server/scripts/migrate.js status --db-name=<name>` and confirm `000001_baseline_indexes` is `applied` with a valid checksum and no pending, failed, or locked migrations.
6. **Configure managed mode**: Set `INDEX_MANAGEMENT_MODE=managed` in your deployment environment.
7. **Restart and verify health**: Restart the application and verify `/api/health/ready` returns `200 OK`.
8. **Rollback limitations & recovery**: Migrations are forward-only. Rolling back application code without reverting incompatible schema/index changes is not automatic; if a migration fails or is interrupted (`running` / `MIGRATION_LOCKED`), startup will fail closed until the issue is resolved and the migration is completed.

### Fresh Installations (`managed` mode)
1. **Provision the empty database**: Start MongoDB and ensure `MONGO_URI` is reachable.
2. **Configure migration access**: Set `MONGO_URI` (and target `--db-name=<name>`).
3. **Inspect migration status and plan**:
   ```bash
   node server/scripts/migrate.js status --db-name=<name>
   node server/scripts/migrate.js plan --db-name=<name>
   ```
4. **Execute the baseline migration explicitly**:
   ```bash
   node server/scripts/migrate.js migrate --db-name=<name> --confirm-migrate
   ```
5. **Verify migration history and checksum**: Run `node server/scripts/migrate.js status --db-name=<name>` to confirm `000001_baseline_indexes` is `applied`.
6. **Start the application in managed mode**: Set `INDEX_MANAGEMENT_MODE=managed` and start the server.

### M57 Extensions: Verification, Resumable Checkpoints & Historical Binary Limitations
- **Explicit Resume**: If a `resumable: true` nontransactional migration is interrupted or fails, normal `migrate` remains blocked. After resolving the cause, resume explicitly from the checksum-bound checkpoint:
  ```bash
  node server/scripts/migrate.js resume --db-name=<name> --id=<migrationId> --confirm-migrate
  ```
- **Postcondition Verification**: Migrations defining `verify()` are only marked `applied` after `verify()` passes.
- **Historical Binary Rollback Limitation**: Only M57+ binaries understand `phase: 'expand'` + `backwardCompatible: true` metadata. Rolling back to a pre-M57 binary after applying any new migration will still fail closed with `UNKNOWN_MIGRATION` and requires database restore (`restore.mjs`).

### M57.1 Stale-Lock Recovery After Process Crash
- **No automatic lock expiry**: Locks never expire by age/timeout. If a migration process crashes, `resume` fails closed with `LOCK_CONFLICT`.
- **Recovery sequence**:
  1. Confirm all `server` and migration CLI processes are stopped.
  2. Identify the interrupted migration ID and `ownerId` via `node server/scripts/migrate.js status --db-name=<name>`.
  3. Recover the stale lock atomically (preserving `migration_checkpoints`):
     ```bash
     node server/scripts/migrate.js recover-lock --db-name=<name> --id=<migrationId> --expected-owner=<ownerId> --confirm-quiescence --confirm-recover-lock
     ```
  4. Resume from the preserved checkpoint:
     ```bash
     node server/scripts/migrate.js resume --db-name=<name> --id=<migrationId> --confirm-migrate
     ```

### M59 Orphan-Lock Recovery States (`recover-lock`)
- `recover-lock` handles three verified states (all requiring `--confirm-quiescence --confirm-recover-lock` and exact `--expected-owner`):
  1. `interrupted_with_history` (`running`/`failed` + lock): clears lock, preserves checkpoints for `resume`.
  2. `lock_only` (crash before history creation): requires matching `migrationId` and `checksum` on the lock document (ambiguous legacy locks fail closed).
  3. `applied_stale_lock` (crash after `applied` before lock release): clears stale lock without rerunning the migration.
