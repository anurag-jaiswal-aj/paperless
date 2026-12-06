# M27 Backup & Restore Implementation

- **`backup/Dockerfile`:** Preserved `USER 10001:10001` and `CMD ["trap 'exit 0' TERM INT; sleep infinity & wait"]`; added `nodejs`, documented `mongodump`/`mc` prerequisites, and copied `backup/scripts/` into `/backup/scripts/`.
- **`backup/scripts/backup.mjs`:** Exported `runBackup`, `validateBackupConfig`, `buildManifest`, `redactSecrets`, `createLogger`, `defaultExecCommand`, and `EXIT_CODES`. Refuses to overwrite existing backup destinations, redacts secrets/URI credentials from logs, and releases quiescence in `finally`.
- **`backup/scripts/restore.mjs`:** Exported `runRestore`, `validateRestoreArgs`, `verifyManifest`, and `RESTORE_EXIT_CODES`. Enforces `--confirm-restore=YES` and SHA-256 manifest verification.
- **`server/src/services/backupTooling.test.js`:** 9 unit tests using mocked adapters and temp fixtures (never invoking real `mongodump`, `mc`, or live infrastructure).
