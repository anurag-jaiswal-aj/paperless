# M36 Preflight and Approval Status

## 1. Repository & Preservation Baseline
- **Branch:** `main`
- **HEAD:** `2e30fe43eb79c3373475dbf78040690533d94845`
- **Git Status Entries:** `149`
- **Protected `PROJECT_CONTEXT_HANDOVER.md` SHA-256:** `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084` (**UNCHANGED**)

## 2. Staging Resource & Collision Check (Read-Only)
- **Compose Project:** `paperless-m34-staging`
- **Existing Containers / Volumes / Networks:** None (`0` containers, `0` volumes, `0` networks)
- **Host Port `18080`:** Free
- **Root `.env`:** Absent (no production `.env` inheritance risk)
- **`.env.m34-staging`:** **Absent** (must be created/provided before Gate 1 with staging-only `JWT_SECRET`, `JWT_REFRESH_SECRET`, `FRONTEND_URL=http://127.0.0.1:18080`, `STAGING_PORT=18080`, `MINIO_BUCKET=paperless-staging`, and staging `BACKUP_INTERNAL_TOKEN`)
- **Compose Validation:** `docker compose -f docker-compose.staging.yml config --quiet` exited `0`.

## 3. Source & Restore Target Contract
- **Source Database:** `paperless_staging`
- **Source Bucket:** `paperless-staging`
- **Restore Database:** `paperless_staging_restore`
- **Restore Bucket:** `paperless-staging-restore`

## 4. Approval Status
- **Gate 1 (Start disposable staging stack):** **PENDING USER APPROVAL**
- **Gates 2–5:** **NOT REQUESTED / NOT AUTHORIZED**
