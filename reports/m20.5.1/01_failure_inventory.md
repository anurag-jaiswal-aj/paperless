# 01 — Failure Inventory

1. `storageJournalIntegration.test.js` (`U02`): `E11000 duplicate key error` on `operationId` due to manual `StorageJournal.create` before `storageService.uploadFile`.
2. `durableS3OrphanRecovery.test.js` (`Remediation Test 1`): HTTP 500 because `vi.restoreAllMocks()` cleared `s3Provider.deleteFiles` and `copyFile` returned a string instead of `{ key, etag }`.
3. `durableS3OrphanRecovery.test.js` (`Fail-Closed Fencing Test E`): `updateCount` asserted `1` synchronously before `await promise1`, while `CleanupLeaseHeartbeat.renew()` awaits `withRequiredTransaction`.
