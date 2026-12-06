# M33 Pre-Implementation State

## 1. Repository & Environment Baseline

- **Branch:** `main`
- **HEAD:** `2e30fe43eb79c3373475dbf78040690533d94845`
- **Git Status Entries:** `148`
- **Node:** `v24.10.0`
- **npm:** `11.6.0`
- **Protected `PROJECT_CONTEXT_HANDOVER.md` SHA-256:** `38ede7a9d36c1bc83b4025c4c87208eb4ad4525de1f94306cbeb19ff5d510084`

## 2. Baseline Backup & Restore Tests

- `npx vitest run --project server server/src/services/backupTooling.test.js server/src/services/restoreTooling.test.js`:
  - **2/2 files passed, 23/23 tests passed** (`backupTooling.test.js`: 12, `restoreTooling.test.js`: 11).

## 3. M32 Findings Targeted in M33

1. `mc` alias and configuration writes under `read_only: true` (`MC_CONFIG_DIR` / `$HOME`).
2. `BACKUP_DIR=/backup/spool` mounted volume root vs `DESTINATION_EXISTS` and restore destination lifecycle.
