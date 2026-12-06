# Storage Deletion Fix and Verification

## 1. Fix Applied
Updated `server/src/controllers/storageJournalIntegration.test.js`:
- Imported `BackupLease` from `../models/backupLease.js` and `openMutationAdmission` from `../middleware/quiescenceGate.js`.
- In `beforeEach`, added:
  - `openMutationAdmission();`
  - `await BackupLease.deleteMany({});`

This ensures `quiescenceGate` admission state and `BackupLease` collection state are cleanly reset before each test without weakening `StorageJournal` or quiescence invariants.

## 2. Verification
- Re-ran `npx vitest run --project server server/src/controllers/storageJournalIntegration.test.js` after the edit.
- Result: `26 passed (26)`, `0` failures (including `D01: Normal deletion removes response and deletes S3 object`).
