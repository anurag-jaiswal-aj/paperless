# Phase 2D.1K.14.1.7.4.1 — Deliverable 2: Baseline & Changed File Inventory

**Document Identifier:** `reports/k14_1_7_4_1/baseline_and_changed_file_inventory.md`  
**Phase:** 2D.1K.14.1.7.4.1 (Independent Closure Audit)  
**Execution Mode:** Strictly Read-Only Audit  
**Audit Timestamp:** 2026-11-25T11:03:00+05:30  
**Baseline Git Anchor:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  

---

## 1. Tracked Changed File Inventory

A complete diff of the working tree against baseline commit `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870` reveals exactly 20 tracked modified files (+1442 / -569 lines):

1. `server/src/controllers/coldStorageBarrierVerification.test.js` (12 lines modified)
2. `server/src/controllers/f05F06RemediationVerification.test.js` (2 lines modified)
3. `server/src/controllers/fencingVerification.test.js` (2 lines modified)
4. `server/src/controllers/formController.js` (5 lines modified)
5. `server/src/controllers/quiescenceDisconnectDrain.test.js` (2 lines modified)
6. `server/src/controllers/quiescenceRemediation2D1F.test.js` (4 lines modified)
7. `server/src/controllers/responseController.js` (155 lines modified: lines 115–170 `computeUploadedFileMeta`, lines 640–720 metadata passing)
8. `server/src/controllers/standaloneFailClosed.test.js` (2 lines modified)
9. `server/src/models/response.js` (4 lines modified)
10. `server/src/models/storageJournal.js` (65 lines modified: lines 435–460 `markAbandoned` hardening, TTL immunity defaults)
11. `server/src/models/submissionReservation.js` (17 lines modified)
12. `server/src/services/StorageService.js` (716 lines modified: journal tracking, copyFile options, quiescence barriers)
13. `server/src/services/instanceLeaseService.js` (253 lines modified)
14. `server/src/services/prefixSweepService.js` (106 lines modified)
15. `server/src/services/quiescenceService.js` (209 lines modified)
16. `server/src/services/reconciliationScheduler.js` (54 lines modified)
17. `server/src/services/storageReconciliationService.js` (130 lines modified)
18. `server/src/utils/dbTransaction.js` (123 lines modified)
19. `server/src/utils/dbTransaction.test.js` (51 lines modified)
20. `server/src/utils/submissionReservationManager.js` (99 lines modified)

---

## 2. Untracked Files Inventory

The working tree contains exactly 6 untracked filesystem entities:
1. `PROJECT_CONTEXT_HANDOVER.md` — STRICTLY PROTECTED handover file (untouched, timestamp Nov 17 09:23).
2. `reports/` — Directory containing historical audit reports (`k14_1_7/` through `k14_1_7_4/`) and the new audit directory `k14_1_7_4_1/`.
3. `server/src/services/causalBarrierService.js` — Causal reconciliation and write-barrier service.
4. `server/src/tests/` — Test directory containing all 7 `causalFence` test suites.
5. `server/src/utils/recoveryVerifier.js` — Offline recovery verifier engine.
6. `server/src/utils/recoveryVerifier.test.js` — Offline recovery verifier 72-case test suite.
