# M40 — Backup Retention & Off-Host Replication Readiness Assessment

## 1. Executive Summary & Readiness Verdict
- **M40 Verdict:** **PASS WITH LIMITATIONS** (Readiness Verdict: **NOT READY FOR PRODUCTION OFF-HOST DR / AUTOMATED RETENTION**).
- **Current Retention Status:** **Not implemented.** Neither `backup.mjs`, `restore.mjs`, nor `self-hosting-runbook.md` configures or enforces backup retention, pruning, or rotation.
- **Current Off-Host Replication Status:** **Not implemented.** `backup_spool:/backup/spool` is a local named Docker volume on the same host as `mongo_data` and `minio_data` (single failure domain).

## 2. Current-State Inventory
- **Backup Spool:** `backup_spool:/backup/spool` (`docker-compose.yml:240,247`).
- **Backup Artifact Layout:** `mongo/<sourceDb>/*.bson`, `objects/`, `manifest.json`, and `BACKUP_COMPLETE.json` (`{ backupId, completedAt, manifestSha256 }`).
- **Restore Completeness Gate (M39A):** `restore.mjs` (`verifyManifest`) enforces `BACKUP_COMPLETE.json` presence, schema validation, `manifestSha256` match against `manifest.json`, symlink/path-traversal containment, and per-file SHA-256 verification before `mongorestore --drop` or `mc mirror --overwrite`.
- **MinIO Configuration:** `cgr.dev/chainguard/minio:latest` runs without versioning, Object Lock, or lifecycle rules configured in `minio-init`.

## 3. Retention Policy Options
- **Count-based (`keep-last N`):** Simple, guarantees `N >= 1` recovery points, but does not bound age if backups are irregular.
- **Age-based (`keep-within D days`):** Bounds storage horizon, but **unsafe alone** (repeated backup failures > `D` days would delete the last valid recovery point).
- **Combined Age + Minimum-Count (Recommended):** Retain all backups within `D` days **and** always preserve at least `N >= 2` verified `BACKUP_COMPLETE.json` backups regardless of age.
- **Concurrency & Partial-Backup Safety:** Retention must never prune directories lacking `BACKUP_COMPLETE.json` unless older than an orphan TTL (e.g. `>24h`) and no quiescence lease is active.

## 4. Off-Host Replication Options
- **Separate-Host MinIO / S3-Compatible Object Store (Recommended):** Uses `mc` (`minio-client` already in `backup/Dockerfile`) to push completed backups (`BACKUP_COMPLETE.json` uploaded **last**) over HTTPS to an independent failure domain.
- **Self-Hosted Remote Storage (`rsync`/SSH):** Requires adding `openssh-client`/`rsync` to `backup/Dockerfile`.
- **Operator-Managed Offline Copies:** Manual `docker cp` / volume export; high operational toil, no automation.

## 5. Lifecycle & Integrity Model
`CREATED` (in-flight `backup.mjs`) → `BACKUP_COMPLETE` (`BACKUP_COMPLETE.json` written atomically) → `VERIFIED` (M39A manifest & checksums) → `REPLICATED` (off-host copy + `BACKUP_COMPLETE.json` uploaded last) → `RETENTION_ELIGIBLE` (only after `REPLICATED` or explicit local-only override, preserving `N >= 2`).

## 6. Security & Threat Model
- Primary host replication credentials must be **separate** from primary MinIO credentials and scoped to **write/put-only** (no `s3:DeleteObject` or lifecycle modification on the secondary target).
- Enable **Object Lock (WORM)** / bucket versioning on the secondary target so compromised primary credentials cannot destroy off-host backups.

## 7. RPO / RTO Considerations
- Production RPO/RTO targets cannot be promised until `mongodump`, `mc mirror`, `buildManifest` SHA-256, and off-host transfer durations are measured on representative production data volumes.

## 8. Phased Implementation Roadmap
1. **M41 — Atomic `BACKUP_COMPLETE.json` & Retention/Pruning Script (Local):** Write `BACKUP_COMPLETE.json` atomically (`tmp` + `rename`), add `prune.mjs` with minimum-keep `N >= 2`, orphan TTL, and quiescence-lock awareness, with Vitest coverage.
2. **M42 — Off-Host S3/MinIO Replication (`replicate.mjs`):** Replicate completed backups using `mc` with `BACKUP_COMPLETE.json` uploaded last and mocked/isolated tests.
3. **M43 — Live Staging Replication & Retention Drill (Gated):** Obtain explicit infrastructure approval to test against a separate disposable remote bucket.
