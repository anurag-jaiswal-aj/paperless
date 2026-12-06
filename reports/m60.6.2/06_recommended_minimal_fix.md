# M60.6.2 — Recommended Minimal Fix (Not Executed)

- **Smallest Safe Fix**: No file edits or backup image rebuild needed. When authorized to retry Gate 4, construct `MC_HOST_paperless` in-memory inside `paperless-backup-1` from its existing `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and `S3_ENDPOINT` env vars and run `node /backup/scripts/backup.mjs` once.
- **Required Approval Wording**: *"Authorize Gate 4 retry: derive MC_HOST_paperless in-memory inside paperless-backup-1 from existing S3_* env vars and execute coordinated backup once."*
