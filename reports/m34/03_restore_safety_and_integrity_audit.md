# M34 Restore Safety and Integrity Audit

- **Explicit Targets:** `restore.mjs` requires `--confirm-restore=YES`, `--target-mongo-uri` / `RESTORE_TARGET_MONGO_URI`, `--target-s3-bucket` / `RESTORE_TARGET_MINIO_BUCKET`, and `MINIO_ALIAS` (no fallback to `MONGO_URI`, `MINIO_BUCKET`, or `S3_BUCKET`).
- **Pre-Restore Validation:** `validateTargetDirectory` checks existence, directory type, and non-emptiness; `verifyManifest` checks NUL bytes, path traversal (`..`, absolute paths), and SHA-256 checksums for all `mongo/` and `objects/` files before `mongorestore --drop` or `mc mirror --overwrite`.
- **Symlink Gap:** `validateTargetDirectory` and `verifyManifest` use `stat`/`readFile` without `lstat`/`realpath` containment checks.
- **Approval-Gated Operations:** Executing `restore.mjs`, stopping/restarting containers, provisioning disposable targets, and staging backup artifacts.
