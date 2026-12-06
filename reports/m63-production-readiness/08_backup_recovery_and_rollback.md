# M63 — Backup, Recovery and Rollback

- **Backup/Restore Tooling:** `backup/scripts/backup.mjs`, `restore.mjs`, `replicate.mjs` (verified in M60 Gate 4 & Gate 8).
- **Rollback Plan:** Because `000002_workspace_foundation.mjs` is `phase: 'expand'` and `backwardCompatible: true`, binary-first rollback to pre-M62.1 is supported without a destructive down-migration; full state rollback uses `restore.mjs --confirm-restore=YES` from pre-migration backup.
