# M61.0 — Backend and Database Architecture Audit

## 1. Backend Architecture
- **Express Bootstrap (`server/src/server.js`, 1,322 lines):** Handles Express app wiring, MongoDB connection (`connectDB`), startup config validation (`validateStartupConfig`), readiness probing (`readinessHandler`), and graceful shutdown (`createGracefulShutdown`).
- **Controllers:** `formController.js` (3,474 lines), `responseController.js` (2,882 lines), `authController.js` (1,119 lines), `aiController.js`, `quiescenceController.js`. Controllers currently mix HTTP handling with business logic, Mongoose transactions, S3 orchestration, and CSV streaming (`TD-S1`).
- **Services:** Well-factored domain services exist for storage (`StorageService.js`, `S3StorageProvider.js`, `storageReconciliationService.js`, `reconciliationScheduler.js`), AI (`AIService.js`, `OpenAIProvider.js`), upload admission (`uploadAdmissionService.js`), and quiescence (`quiescenceService.js`, 2,231 lines).
- **Coupling:** `server.js:56-62` imports login-protection lifecycle singletons directly from `authController.js` (`TD-S2`).

## 2. Database & Migration Compatibility
- **Models:** `User` (`user.js`), `Form` (`form.js`), `Question` (`question.js`), `Response` (`response.js`), `SubmissionReservation` (`submissionReservation.js`), `StorageJournal` (`storageJournal.js`), `AppWorker` (`appWorker.js`), `BackupLease` (`backupLease.js`), `LoginAccount`, `LoginPair`.
- **M60 Managed Index Compatibility:** `INDEX_MANAGEMENT_MODE=managed` + `SCHEMA_COMPATIBILITY_MODE=enforce` verified in M60.8.2/M60.9.0 with all 25 baseline indexes. Future M61 schema additions (e.g., Form `theme` subdocument, `Webhook` collection/indexes) must follow additive schema rules and include migration/index updates where indexed.
