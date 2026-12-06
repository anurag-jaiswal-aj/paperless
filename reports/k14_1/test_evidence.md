# Paperless Phase 2D.1K.14.1 — Test Evidence Report

**Document Version:** 1.0.0  
**Phase:** 2D.1K.14.1 (Offline Recovery Verifier Implementation)  
**Execution Date:** 2026-11-24  
**Test Runner:** Vitest v5.0.3  
**Status:** All Tests Passing (178/178 tests, 100%)  

---

## 1. Test Suite Summary Matrix

| Suite Name | Target File | Test Count | Passed | Failed | Duration | Topology | Exit Code |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Dedicated Recovery Verifier** | `server/src/utils/recoveryVerifier.test.js` | 43 | 43 | 0 | 295ms | Isolated FS Fixtures (Zero I/O) | 0 |
| **Quiescence Atomicity Closure** | `server/src/controllers/quiescenceAtomicityClosureK14022.test.js` | 10 | 10 | 0 | 3.11s | WiredTiger MongoMemoryReplSet | 0 |
| **Quiescence State-Machine Closure** | `server/src/controllers/quiescenceClosureK1402.test.js` | 25 | 25 | 0 | 35.18s | In-Memory Standalone + ReplSet | 0 |
| **Quiescence Safety Remediation** | `server/src/controllers/quiescenceSafetyRemediation.test.js` | 16 | 16 | 0 | 23.86s | In-Memory Standalone MongoDB | 0 |
| **Quiescence Gate Middleware** | `server/src/middleware/quiescenceGate.test.js` | 20 | 20 | 0 | 1.82s | Express Mock + In-Memory Store | 0 |
| **Quiescence Disconnect Drain** | `server/src/controllers/quiescenceDisconnectDrain.test.js` | 11 | 11 | 0 | 5.64s | Express Pipeline + Async S3 Stubs | 0 |
| **Single-Instance Mutual Exclusion** | `server/src/controllers/quiescenceSingleInstance.test.js` | 3 | 3 | 0 | 1.90s | Standalone In-Memory MongoDB | 0 |
| **Reconciliation Scheduler** | `server/src/services/reconciliationScheduler.test.js` | 10 | 10 | 0 | 2.71s | Background Timers + Worker Stubs | 0 |
| **F05/F06 Remediation Verification** | `server/src/controllers/f05F06RemediationVerification.test.js` | 21 | 21 | 0 | 2.62s | S3 Provider Mocks + CurrentOp Stubs | 0 |
| **Quiescence Controller API** | `server/src/controllers/quiescenceController.test.js` | 19 | 19 | 0 | 9.55s | Supertest HTTP + In-Memory MongoDB | 0 |
| **TOTAL** | **10 Test Suites** | **178** | **178** | **0** | **~86s** | **Multi-Topology Verified** | **0** |

---

## 2. Dedicated Verifier Test Details (`recoveryVerifier.test.js`)

**Execution Command:**  
`npx vitest run server/src/utils/recoveryVerifier.test.js`

### Test Cases Enumeration (43 Tests):
1. **Case 1:** Passes completely valid synthetic recovery set with `PASS` decision.
2. **Case 2:** Fails closed with `MISSING_MANIFEST` when `manifest.json` is absent.
3. **Case 3:** Fails closed with `UNSUPPORTED_SCHEMA_VERSION` when version is unsupported (`99.0.0`).
4. **Case 4:** Fails closed with `MISSING_ARTIFACT_FILE` when MongoDB backup file is missing.
5. **Case 5:** Fails closed with `MISSING_ARTIFACT_FILE` when MinIO inventory file is missing.
6. **Case 6:** Fails closed with `INVALID_FIELD_TYPE` when artifact path is empty or non-string.
7. **Case 7:** Detects and fails path traversal attempt escaping recovery root (`../../../etc/passwd`).
8. **Case 8:** Detects and fails leaf symlink escaping recovery set root.
9. **Case 8b:** Detects and fails intermediate directory symlink escaping recovery set root.
10. **Case 9:** Fails closed with `ARTIFACT_SIZE_MISMATCH` when declared size differs from actual.
11. **Case 10:** Fails closed with `CHECKSUM_MISMATCH` when artifact content was corrupted.
12. **Case 11:** Fails closed with `DUPLICATE_OBJECT_KEY` when inventory lists duplicate keys.
13. **Case 12:** Fails closed when inventory omits an object committed in `StorageJournal`.
14. **Case 13:** Fails closed when inventory contains an object outside declared prefix.
15. **Case 14:** Fails closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` when journal references non-existent key.
16. **Case 15:** Fails closed with `UNRESOLVED_JOURNAL_OPERATIONS` when journal has `PENDING`/`DISPATCHED` records.
17. **Case 16:** Identifies cross-store generation limitation and reports `NOT_VERIFIABLE_OFFLINE`.
18. **Case 17:** Fails closed with `MISMATCHED_RECOVERY_SET_ID` when mongo artifact ID differs from manifest.
19. **Case 18:** Blocks recovery admission with `TIMESTAMP_ONLY_ORDERING_INSUFFICIENT` when protocol is timestamp-only.
20. **Case 19:** Blocks admission with `MISSING_ADMISSION_FREEZE_EVIDENCE` when `admissionFreeze` is false.
21. **Case 20:** Blocks admission with `MISSING_WORKER_HALT_EVIDENCE` when `workerHalt` is false.
22. **Case 21:** Blocks admission with `MISSING_STORAGE_FREEZE_EVIDENCE` when `storageFreeze` is false.
23. **Case 22:** Blocks admission with `LATE_OPERATION_UNCERTAINTY` when `unresolvedLateOperationsDeclared` is true.
24. **Case 23:** Fails closed with `MALFORMED_INVENTORY` when inventory JSON is syntactically invalid.
25. **Case 24:** Fails closed with `INPUT_SIZE_EXCEEDED` when manifest exceeds size ceiling.
26. **Case 25:** Fails closed with `UNREADABLE_ARTIFACT` / `MISSING_ARTIFACT_FILE` when file is unreadable (directory).
27. **Case 26:** Fails closed with `UNKNOWN_CRITICAL_MANIFEST_FIELD` when unrecognised fields are injected.
28. **Case 27:** Guarantees read-only behavior; leaves all fixture bytes and hashes unmodified.
29. **Case 28:** Guarantees zero network connections; never invokes mongoose or network sockets.
30. **Case 29:** Guarantees zero daemon side effects; leaves zero active timers or workers.
31. **Case 30:** Guarantees zero TTLMonitor side effects; never interacts with MongoDB admin or TTL.
32. **Case 31:** Fails closed with `ACTIVE_INSTANCE_DETECTED` when `BackupLease` indicates active server instance.
33. **Case 32:** Classifies binary archive format as `NOT_VERIFIABLE_OFFLINE` without restore tooling.
34. **Case 33:** `assertSafePath` rejects null bytes and path escaping.
35. **Case 34:** `computeFileSha256` returns exact lowercase hex hash.
36. **Case 35:** Exports expected constants and schema versions.
37. **Case 36:** Fails closed with `MALFORMED_MONGO_BACKUP` on hollow `{}` MongoDB backup.
38. **Case 37:** Fails closed with `MALFORMED_MONGO_BACKUP` on `null` MongoDB backup.
39. **Case 38:** Fails closed with `STORAGE_FREEZE_BARRIER_UNVERIFIED` when `storageLocked` is false in DB.
40. **Case 39:** Correctly handles batch `DeleteObjects` and fails if deleted object is present in inventory.
41. **Case 40:** Fails closed when zero-byte journal entry mismatches non-empty inventory payload.
42. **Case 41:** Fails closed when manifest `quiescence.status` is invalid or unquiesced.
43. **Case 42:** Gracefully handles null or primitive elements in `storageJournals` without crashing.

---

## 3. Failed Attempts & Reconciliation Log

During test-driven development and adversarial specialist feedback, the following initial failures occurred and were rigorously investigated, resolved, and reconciled:

1. **Attempt 1: Fixture Size Inversion in Cases 16 & 32**
   - *Failure:* Tests passed custom `sizeBytes: 10`, triggering `ARTIFACT_SIZE_MISMATCH` in Stage B prior to reaching Stage C/E.
   - *Reconciliation:* Refactored test fixture helper to use actual generated file sizes and hashes before asserting downstream generation and format codes.
2. **Attempt 2: Directory Path Unreadable Check in Case 25**
   - *Failure:* Replacing a file with a directory caused `fs.statSync().size` to compare directory size rather than asserting regular file type.
   - *Reconciliation:* Added explicit `!stat.isFile()` check in `verifyArtifactIntegrity`, emitting `UNREADABLE_ARTIFACT`.
3. **Attempt 3: Warning vs. Stage Priority in Decision Compiler (Cases 18–22)**
   - *Failure:* Initial `compileDecision` evaluated `allStagesPassed` before checking warnings, causing Stage E warnings (`MISSING_ADMISSION_FREEZE_EVIDENCE`, `LATE_OPERATION_UNCERTAINTY`) to fail as `FAIL` rather than `BLOCKED`.
   - *Reconciliation:* Re-ordered `compileDecision` logic:
     1. Errors $\rightarrow$ `FAIL`
     2. Warnings $\rightarrow$ `BLOCKED`
     3. Unsupported Format / Unverifiable Offline $\rightarrow$ `NOT_VERIFIABLE_OFFLINE`
     4. Incomplete Stages without warning $\rightarrow$ `FAIL`
     5. All Passed $\rightarrow$ `PASS`.
   - *Result:* All 43 tests pass cleanly with exact classification match.
