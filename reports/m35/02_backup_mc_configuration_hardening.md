# M35 — MinIO Client Configuration and Backup Contract Hardening

## Summary
Hardened `backup/scripts/backup.mjs` to explicitly validate `MC_HOST_<alias>` before any destructive or external operation and to redact `MC_HOST_<alias>` values and credentials from all backup logs.

## Changes
1. **`backup/scripts/backup.mjs`**
   - **`validateBackupConfig(env)`**:
     - Computes `MC_HOST_${minioAlias}` from `config.minioAlias` and requires it to be non-empty.
     - Parses it with `new URL(...)` and enforces `http:` or `https:` protocol with a non-empty `hostname`.
     - Fails closed with `EXIT_CODES.INVALID_CONFIG` (`1`) when missing, empty, or malformed.
   - **Secret Redaction**:
     - Added `config.mcHost` / `env[`MC_HOST_${config.minioAlias}`]` to the `secrets` array passed to `createLogger(secrets)` in `runBackup()`.
     - Added `MC_HOST_<alias>` to the `redactSecrets(...)` call in the `isMain` top-level error handler.
   - **Isolation & Cleanup**:
     - Verified `MC_CONFIG_DIR` per-invocation directory creation (`0o700`), `--config-dir` flag usage, `finally` cleanup (`fs.rm(..., { recursive: true, force: true })`), and `SIGINT`/`SIGTERM` best-effort quiescence release without claiming remote cancellation.

2. **`server/src/services/backupTooling.test.js`**
   - Updated `baseEnv` fixture to provide `MC_HOST_myminio`.
   - Added focused tests for:
     - Valid `MC_HOST_<alias>` configuration.
     - Missing or empty `MC_HOST_<alias>` failing closed with `EXIT_CODES.INVALID_CONFIG`.
     - Malformed `MC_HOST_<alias>` failing closed with `EXIT_CODES.INVALID_CONFIG`.
     - Redaction of `MC_HOST_<alias>` value and credentials from backup logs.

## Verification
Ran:
```bash
npx vitest run --project server server/src/services/backupTooling.test.js
```
Result: **19/19 tests passed**.
