# M60.10.0 — Restore CLI and Isolation Audit

- `backup/scripts/restore.mjs` requires `--target-dir=<dir>`, `--confirm-restore=YES`, `RESTORE_TARGET_MONGO_URI`, and `RESTORE_TARGET_MINIO_BUCKET`, with `nsInclude=paperless_staging.*`, `nsFrom=paperless_staging.*`, `nsTo=<targetDb>.*`.
