# M60.6.18 — Backup Integrity Hardening

- Added negative tests in `server/src/services/backupTooling.test.js` for:
  - Missing/inaccessible bucket (`mc ls` throws -> `MC_MIRROR_FAILED`, no `BACKUP_COMPLETE.json`).
  - Malformed JSON from `mc ls` (`MC_MIRROR_FAILED`, no `BACKUP_COMPLETE.json`).
  - Source has objects but `objects/` dir is empty (`MANIFEST_FAILED`, no `BACKUP_COMPLETE.json`).
