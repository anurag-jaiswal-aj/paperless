# 04 — Upload Suite Repairs

- `storageJournalIntegration.test.js` (`U02`): Removed redundant manual `StorageJournal.create` block so `storageService.uploadFile` creates the journal intent (`DISPATCHED`).
- `durableS3OrphanRecovery.test.js` (`Remediation Test 1`): Re-spied `s3Provider.deleteFiles` and returned `{ key: destinationKey, etag: '"mock-copy-etag"' }` from `s3Provider.copyFile`.
- `durableS3OrphanRecovery.test.js` (`Fail-Closed Fencing Test E`): Asserted `expect(promise1).toBe(promise2)` synchronously and `expect(updateCount).toBe(1)` after `await promise1`.
