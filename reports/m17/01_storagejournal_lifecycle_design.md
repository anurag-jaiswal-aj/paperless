# 01 — StorageJournal Lifecycle Design

- Added `DEAD_LETTER: 'DEAD_LETTER'` to `STORAGE_JOURNAL_STATUS` (`server/src/models/storageJournal.js`).
- Added `StorageJournal.markDeadLetter(operationId, expectedEpoch, { errorDetails, lockedBy, now })` CAS helper.
- Updated `StorageJournal.confirmOperation` to accept optional `vacuumAt` without altering `PUT_OBJECT`/`COPY_OBJECT`/`MULTIPART_UPLOAD` behavior.
