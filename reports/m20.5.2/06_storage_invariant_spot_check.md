# 06 — Storage Invariant Spot-Check

- `StorageJournal.commitInTransaction` (`server/src/models/storageJournal.js:370-396`) and `responseController.js:980-994` fail closed with HTTP 500 on missing `CONFIRMED` journal records.
- CAS/epoch protections, `DEAD_LETTER`, `vacuumAt` 7-day retention on reconciled deletes, and `SubmissionReservationManager` rollback/quarantine remain intact.
