# M63 Final Release Verification Report

## 1. Release Candidate Identity
- **Branch**: `main`
- **HEAD SHA**: `2e30fe43eb79c3373475dbf78040690533d94845` (plus uncommitted M61–M63.3 working-tree changes)
- **Protected State**:
  - `PROJECT_CONTEXT_HANDOVER.md` SHA-256: `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`
  - `.env.staging` permissions: `600`

## 2. Remote CI Evidence
- `gh auth status` succeeded; `gh run list -L 5` returned `no runs found` (`.github/` is not yet committed/pushed).
- **External Gate**: Commit and push through the normal release process and verify `.github/workflows/ci.yml` and `.github/workflows/dependency-audit.yml` pass on the exact release SHA.

## 3. MongoDB & S3-Compatible Recovery Rehearsal
- **MongoDB (`mongo:7` disposable container)**: `mongodump` -> `dropDatabase()` -> `mongorestore` -> verified `RESTORED_DOC=rehearsal-doc` (exit `0`).
- **S3-Compatible MinIO (`cgr.dev/chainguard/minio:latest` + `paperless-backup:latest`)**: `mc mb` -> `mc pipe` -> `mc mirror` backup -> `mc rm` -> `mc mirror` restore -> `mc cat` verified `hello s3 rehearsal` (exit `0`).
- All disposable containers, networks, and temp directories were cleaned up.

## 4. Staging Readiness & Configuration
- `docker ps` showed 0 running staging containers; `http://127.0.0.1:8080/api/ready` is not running (HTTP `000`).
- Fixed `docker-compose.staging.yml` to wire `WEBHOOK_ENCRYPTION_KEY` into `server.environment` and `backup.environment`; `docker compose -f docker-compose.staging.yml config --quiet` exited `0`.
- Staging write-dependent deployment, migrations, and functional smoke tests remain gated on explicit staging authorization.
