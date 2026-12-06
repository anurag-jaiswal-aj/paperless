# 03 — Upload Pipeline Remediation

- `submitResponse` (`responseController.js:980-994`) is **correct** and fail-closed: it must not commit a `Response` if `StorageJournal.commitInTransaction` cannot match `promotedFinalKeys`.
- No production code was weakened. The 3 legacy upload suites (`durableS3OrphanRecovery.test.js`, `durableSubmissionReplicaSet.test.js`, `storageJournalIntegration.test.js`) are documented as mock-bypass contract drift (their `storageService` spies bypass `StorageJournal` creation).
