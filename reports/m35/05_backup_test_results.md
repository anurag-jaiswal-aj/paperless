# M35 Backup Test Results

- **Command:** `npx vitest run --project server server/src/services/backupTooling.test.js`
- **Exit Code:** `0`
- **Result:** `1/1` file passed, `19/19` tests passed (`0` skipped).
- **Coverage:** Valid `MC_HOST_<alias>`, missing/empty `MC_HOST_<alias>`, malformed `MC_HOST_<alias>`, secret redaction of `MC_HOST_<alias>`, `MC_CONFIG_DIR` isolation (`0o700`), cleanup on success/failure, and `BACKUP_DIR` mount-root / non-empty refusal.
