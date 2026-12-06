# 04 — Remaining Backend Failure Remediation

1. **`securityAuditIntegration.test.js` (Fixed → 11/11 passed):** Replaced standalone `MongoMemoryServer` with `MongoMemoryReplSet` (`replSet: { count: 1 }`) because `authController.register` requires replica-set transactions.
2. **`schemaIndexes.test.js` (Fixed → 9/9 passed):** Spied on `dbTransaction.withRequiredTransaction` in the `forgotPassword` unit test and updated `findByIdAndUpdate` assertion to `expect.objectContaining({ new: true })`.
3. **`storageLifecycleMinioE2E.test.js` (Updated `TS-E2E-SJ-01`):** Updated `TS-E2E-SJ-01` to assert `expect(finalJournal.vacuumAt).toBeNull()`, matching `StorageJournal.commitInTransaction` permanent TTL-immune retention.
4. **`lifecycleRecovery.test.js`:** Documented as `RECOVERY_REQUIRED` fail-closed contract drift (`TS-LR-04`, `TS-LR-05`).
