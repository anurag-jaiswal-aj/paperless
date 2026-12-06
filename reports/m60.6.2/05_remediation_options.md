# M60.6.2 — Remediation Options

1. **In-container env derivation during `exec` (Smallest Safe Fix, no rebuild)**: Derive `MC_HOST_paperless` in-memory inside `paperless-backup-1` from `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_ENDPOINT` (`minio:9000`) when invoking `node /backup/scripts/backup.mjs`.
2. **Compose `MC_HOST_paperless` forwarding**: Requires Compose/env change and container recreation.
3. **Modify `backup.mjs`**: Unnecessary and would require image rebuild.
