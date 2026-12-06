# M35 Integrated Staging Runtime Contract

| Concern | Verified Configuration |
|---|---|
| Compose environment | `docker-compose.staging.yml` (`-p paperless-m34-staging`, `--env-file .env.m34-staging`) |
| `.env` handling | Explicit `--env-file` prevents root `.env` inheritance |
| API endpoint | `API_BASE_URL=http://server:5000` |
| Backup directory | `BACKUP_DIR=/backup/spool` (`staging_backup_spool:/backup/spool`) |
| `mc` configuration | `MC_CONFIG_DIR=/tmp/mc-config` (`/tmp:mode=1777,size=128M` `tmpfs`, per-invocation `0o700` dir) |
| `mc` alias | `MINIO_ALIAS=${MINIO_ALIAS:-stagingminio}` + `MC_HOST_stagingminio` validated in `backup.mjs` |
| Credentials | Redacted via `redactSecrets`; never written to `manifest.json` or logs |
| Root filesystem | `read_only: true` |
| Runtime identity | `user: "10001:10001"` |
| Temporary storage | `/tmp` `tmpfs` (`1777`, `128M`) |
| Restore directory | `lstat` + `realpath` containment in `validateTargetDirectory` & `verifyManifest` |
| Symlinks | Rejected for restore root, `manifest.json`, `mongo/`, `objects/`, and all manifest entries |
| Manifest | SHA-256 verified before `mongorestore --drop` or `mc mirror --overwrite` |
| Restore destination | Explicit `--target-mongo-uri` / `--target-s3-bucket` + `--confirm-restore=YES` |
| Cleanup | `finally` removes only per-invocation `mcConfigDir`; never deletes operator data |
