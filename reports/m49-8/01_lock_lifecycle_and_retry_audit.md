# M49.8 — Lock Lifecycle & Retry Audit

- **Same `backupId` on Retry:** `runReplicate` reads `backupId` from `BACKUP_COMPLETE.json` (`replicate.mjs:339-341`), so retries on the same backup directory reuse the same `backupId`.
- **Under `conditional-put-only` (default):** `_locks/${backupId}.lock.json` is retained after both successful and failed runs (`releaseRemoteLock` returns `{ released: false, retained: true }`). Any subsequent retry on the same `backupId` fails closed with `LOCK_CONFLICT` (`8`) until an operator confirms no process is active and manually removes `_locks/${backupId}.lock.json`.
- **Storage Growth:** Bounded 1:1 with `backupId` (~102B JSON object per replicated backup).
