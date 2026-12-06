# M60.6.7 — Phase 2: Compose Scope and Impact

## Target Command

```sh
docker compose --env-file .env.staging up -d --build --no-deps server
```

## Scope & Impact Analysis

- **Service rebuilt**: `server` (`paperless-server`) only.
- **`--no-deps` guarantee**: `mongo`, `minio`, `minio-init`, `client`, and `backup` will **not** be recreated, restarted, or rebuilt.
- **Data persistence**: MongoDB (`paperless_staging`, replica set `rs0`) and MinIO (`paperless-staging`) volumes and running containers remain untouched.
- **Purpose**: Replace the stale `paperless-server` image (`sha256:f6cecf48b0224dfa628c564b719f092390415c102e8cc05664ce2ddeb9b2f1c4`) with an image built from current repository source so `/api/admin/quiescence` routes are present.
- **Backup execution**: No backup is executed in M60.6.7.
