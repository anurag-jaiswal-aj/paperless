# M60.7.1-DEPLOY-PREFLIGHT — Postdeployment Verification Plan

1. Verify `paperless-server` is `running healthy` (`RestartCount=0`) and `/app/scripts/migrate.js` exists.
2. Verify `paperless-mongo-1` and `paperless-minio-1` identities are unchanged.
3. Verify `GET http://127.0.0.1:5000/api/health/ready` → `HTTP 200` and `paperless_staging` (`1/1/3/1`, `migrations: 0, locks: 0`).
