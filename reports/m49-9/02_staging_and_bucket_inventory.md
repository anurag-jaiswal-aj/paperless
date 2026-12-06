# M49.9 — Staging & Bucket Inventory

- **MinIO Container:** `paperless-minio-1` — `Status=running`, `Health=healthy`, `Image=sha256:fdbc0d5b977a24ad86a8525f49c6bec64fe869742f92b9009957e67f80729ae4`.
- **Compose Validation:** `docker compose -f docker-compose.staging.yml --env-file .env.m34-staging config --quiet` — **exit 0**.
- **Dedicated Bucket (`paperless-m49-lock-test`) Residual Objects (Preserved):**
  - `_locks/m49-lock-test-1.lock.json` (`102B`)
  - `_locks/m49-lock-test-2.lock.json` (`102B`)
  - `m49-rep-test-1796191375770/BACKUP_COMPLETE.json` (`166B`)
  - `m49-rep-test-1796191375770/manifest.json` (`230B`)
  - `m49-rep-test-1796191375770/mongo/paperless/test.bson` (`5B`)
  - `m49-rep-test-1796191375770/objects/sample.txt` (`21B`)
