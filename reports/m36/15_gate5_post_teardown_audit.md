# M36 Gate 5.1 — Post-Teardown Audit, Exit-Code Investigation & Preservation Review

## 1. Verdict
**PASS** — Gate 5 teardown succeeded, the exit-code `1` discrepancy is fully explained, all 3 named volumes and `paperless-backup:latest` remain preserved, and M36 can be formally closed.

## 2. Root Cause of Initial Combined Command Exit Code `1`
- `docker compose -p paperless-m34-staging -f docker-compose.staging.yml --env-file .env.m34-staging down` succeeded (`[+] down 8/8`, removing all 6 containers and both networks).
- The chained Phase C command `docker ps -a --filter "label=com.docker.compose.project=paperless-m34-staging" --format "{{.ID}}\t{{.Name}}"` failed with exit code `1` because `docker ps` Go template expects `{{.Names}}` rather than `{{.Name}}` (`can't evaluate field Name in type *formatter.ContainerContext`).
- The corrected `docker ps -a ... --format "{{.ID}}\t{{.Names}}"` exited `0`.

## 3. Current Read-Only Docker Inventory (Post-Teardown)
- **Containers (`paperless-m34-staging`):** `0`
- **Networks (`paperless-m34-staging`):** `0`
- **Preserved Volumes (`local`):**
  - `paperless-m34-staging_staging_backup_spool` (`/var/lib/docker/volumes/paperless-m34-staging_staging_backup_spool/_data`)
  - `paperless-m34-staging_staging_minio_data` (`/var/lib/docker/volumes/paperless-m34-staging_staging_minio_data/_data`)
  - `paperless-m34-staging_staging_mongo_data` (`/var/lib/docker/volumes/paperless-m34-staging_staging_mongo_data/_data`)
  - *(Note: Content-level verification of `backup-m36-retry`, `paperless_staging`, `paperless_staging_restore`, `paperless-staging`, and `paperless-staging-restore` was performed pre-teardown in Gate 4.3 / Gate 5 Phase A; post-teardown checks verify volume presence and metadata without mounting.)*
- **Preserved Image:** `paperless-backup:latest` (`sha256:469895a4ea802b12b3eeaf2a7577c63244ba20f970d66e155c56cffc33d592c5`)

## 4. Preservation & Closure
- `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**).
- No mutating Docker or Git commands were executed.
- **M36 Closure Recommendation:** Close M36 as **PASSED**.
