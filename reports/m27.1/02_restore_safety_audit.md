# M27.1 Restore Safety Audit

Inspected `backup/scripts/restore.mjs`.

## Concrete Defects Found
1. **No Explicit Target Isolation:** `validateRestoreArgs` (`47-61`) only checked `env.MONGO_URI`, `env.MINIO_ALIAS`, `env.MINIO_BUCKET` without requiring explicit `--target-mongo-uri` / `--target-s3-bucket` (or `RESTORE_TARGET_*`), allowing accidental `mongorestore --drop` against a live environment.
2. **Incomplete Manifest Verification:** `verifyManifest` (`68-104`) did not reject empty `manifest.files`, did not verify `mongo/` and `objects/` artifacts exist, did not guard against `..` path traversal, and did not wrap missing-file `readFile` errors with `MANIFEST_INVALID`.
3. **Partial Restore Failure:** If `mongorestore --drop` succeeds and `mc mirror --overwrite` fails, the target is left inconsistent (documented as non-atomic).
