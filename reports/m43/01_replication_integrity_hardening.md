# M43 — Replication Integrity Hardening & Pre-Live Readiness

## 1. Integrity Gap Closed
- M42 verified only `BACKUP_COMPLETE.json` and `manifest.json` on the remote target.
- M43 hardens `backup/scripts/replicate.mjs` so that after uploading `mongo/`, `objects/`, `manifest.json`, and `BACKUP_COMPLETE.json` (last), it iterates over **every** entry in `manifest.files`, fetches the remote artifact via `mc cat <remotePrefix>/<normalizedPath>`, computes its SHA-256 over the returned bytes, and verifies `actualArtifactSha === entry.sha256`.
- Any missing, truncated, or corrupted remote artifact fails closed with `REPLICATE_EXIT_CODES.VERIFICATION_FAILED` (`7`) and never returns `REPLICATION_VERIFIED`.

## 2. M39A & M41 Compatibility
- `restore.mjs` (M39A) and `prune.mjs` (M41) were not modified; source backup directories remain read-only.
- **Limitation:** Live provider testing against a real remote MinIO/S3 bucket remains outside M43 scope and requires separate infrastructure authorization.
