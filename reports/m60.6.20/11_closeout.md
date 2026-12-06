# M60.6.20 — Closeout

**M60.6.20 — PASS: Per-backup destination isolation implemented and locally verified.**

1. **Root cause of `DESTINATION_EXISTS`**: `backup.mjs` rejected any non-empty `BACKUP_DIR`, blocking coexistence with the preserved M60.6.16 directory (`backup-2026-12-05T09-55-03-830Z-d2660608`).
2. **Final contract**: `BACKUP_DIR` is the spool root; each run allocates a unique `backup-<ISO>-<uuid8>` subdirectory, validates `backupId` (`/^backup-[A-Za-z0-9._-]+$/`, no `..`), rejects symlinks and `targetBackupDir` collisions (`DESTINATION_EXISTS`).
3. **Coexistence & preservation**: Multiple backups can safely coexist; `/backup/spool/backup-2026-12-05T09-55-03-830Z-d2660608` remains preserved untouched.
4. **Downstream compatibility**: `restoreTooling.test.js` (`32/32`) and `pruneTooling.test.js` (`4/4`) pass.
5. **Test results**: `59/59` passed (`backupTooling.test.js` 23/23, `restoreTooling.test.js` 32/32, `pruneTooling.test.js` 4/4, exit `0`).
6. **Agent D**: `PASS`.

## Next Step
No staging backup was executed. A fresh preflight and separate explicit authorization are required before retrying Gate 4.
