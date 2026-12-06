# M60.6.20 — Restore, Retention, and Replication Compatibility

- **Restore (`restore.mjs`)**: Operates on an individual `--target-dir` (`/backup/spool/<backupId>`); requires `BACKUP_COMPLETE.json`, `manifest.json`, and `emptyInventorySha256` (for empty buckets).
- **Retention (`prune.mjs`)**: Inventories individual backup directories under the spool root (`4/4` tests passing).
- **Replication (`replicate.mjs`)**: Operates on an individual backup directory.
