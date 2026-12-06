# Final Release Readiness Decision

## Decision: **CONDITIONALLY VERIFIED — DOCUMENTED EXTERNAL GATES**

### Verified Locally
- **Server Suite**: 106/106 files, 2205/2205 tests passed (exit `0`).
- **Client Suite & Build**: 17/17 files, 182/182 tests passed (exit `0`); `vite build` passed (exit `0`).
- **Quality**: `npm run lint` (0 errors, 1 warning), `npm run format:check` (passed), `git diff --check` (passed).
- **Compose**: Both `docker-compose.yml` and `docker-compose.staging.yml` (`WEBHOOK_ENCRYPTION_KEY` wired) pass `docker compose config --quiet` (exit `0`).
- **Recovery Rehearsals**: Isolated `mongo:7` (`mongodump`/`mongorestore`) and isolated MinIO S3 (`cgr.dev/chainguard/minio:latest` + `paperless-backup:latest` `mc mirror`) both passed (exit `0`).

### External Gates Before Production Authorization
1. **Remote GitHub Actions**: Commit and push the release candidate and verify `ci.yml` and `dependency-audit.yml` pass on the exact release SHA.
2. **Staging Write-Dependent Rehearsal**: Start staging stack with `.env.staging`, run pre-migration backup, apply migrations, and execute functional write smoke tests.
