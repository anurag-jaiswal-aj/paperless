# M30 Release Risk Register

1. **BLOCKER:** `backup/Dockerfile` lacks `mongodump`, `mongorestore`, and `mc` binaries.
2. **BLOCKER:** `npm run format:check` fails on 118 files (blocks CI `lint-and-build`).
3. **BLOCKER:** `storageJournalIntegration.test.js:1051` (`D01`) failed with `503` instead of `200` under `npm run test:server` (blocks CI `test`).
4. **HIGH:** `docker-compose.yml:233` (`MINIO_BUCKET=${S3_BUCKET:?...}`) vs `:-paperless` elsewhere; `JWT_SECRET`/`JWT_REFRESH_SECRET`/`FRONTEND_URL` lack `:?` in Compose.
5. **UNVERIFIED:** Live Docker Compose startup, live `test:minio`, and live backup/restore execution.
