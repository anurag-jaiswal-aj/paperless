# 01 — Upload Failure Reproduction

Reproduced HTTP 500 in `durableSubmissionReplicaSet.test.js` (2 failed) and `storageJournalIntegration.test.js` (`U01`, `U03` failed) — 4 failed | 41 passed (45).
- **Exact Throwing Statement (`server/src/controllers/responseController.js:980-994`):**
  `StorageJournal.commitInTransaction(promotedFinalKeys, { responseId: created._id, formId: req.params.formId, session })` returned `matchedCount: 0`, throwing `StorageJournal commit mismatch: expected 1 matching operations, got 0` (`statusCode = 500`).
- **Root Cause:** Those 3 legacy suites (`durableS3OrphanRecovery.test.js`, `durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`) mock `storageService.uploadFile` / `copyFile` with in-memory `Map`s, bypassing `StorageService`'s `StorageJournal` creation.
