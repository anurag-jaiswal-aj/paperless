# M60.6.8 — Validation and Rebuild Plan

## 1. Offline Validation (No Infrastructure Required)
1. **Migration & schema compatibility tests** (uses `MongoMemoryReplSet`):
   ```bash
   npx vitest run --project server \
     server/src/migrations/indexMigration.test.js \
     server/src/migrations/migrationFramework.test.js \
     server/src/migrations/schemaCompatibilityGate.test.js \
     server/src/config/dockerNetworkConnectivity.test.js
   ```
2. **Offline Docker image build & filesystem inspection** (after `server/Dockerfile` edit is authorized):
   ```bash
   docker build -t paperless-server:test ./server
   docker run --rm --entrypoint ls paperless-server:test -la /app /app/migrations /app/scripts
   docker run --rm --entrypoint node paperless-server:test -e "import('./src/migrations/migrationRegistry.js').then(m => console.log(Object.keys(m)))"
   ```

## 2. Staging Rebuild & Recreation (After Authorization)
```bash
docker compose --env-file .env.staging up -d --build --no-deps server
```
- `--no-deps` protects `paperless-mongo-1` and `paperless-minio-1` from recreation/restart.
- Verify `http://127.0.0.1:5000/api/health/ready` returns `HTTP 200` and `docker exec paperless-server grep -n "quiescence" /app/src/server.js` succeeds.
