# Deliverable: adversarial_test_matrix.md
# Phase 2D.1K.14.1.7 — 25-Scenario Adversarial Test Matrix

**Document ID:** `adversarial_test_matrix.md`  
**Phase:** 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Author:** Principal Software Architect & Reliability Engineer  
**Baseline Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Status:** COMPLETE (25/25 TESTS PASSING)  

---

## 1. Master Adversarial Test Matrix

The following table maps the 25 adversarial scenarios implemented across the 7 dedicated test suites in `server/src/tests/causalFence/`, proving the complete remediation of vulnerabilities CE-F01 through CE-F05.

| Test ID | Suite & File | Test Case Name | Fault Injection / Adversarial Condition | Expected Defense Mechanism | Invariant Verified | Outcome |
|:---:|---|---|---|---|:---:|:---:|
| **T01** | Suite 1: `slotCollision` | 1.1: Rejects transaction execution when partitionKey is missing | `withRequiredTransaction` invoked without `partitionKey` | Throws `PartitionKeyRequiredError` (HTTP 400); op callback never invoked | INV-F01 | **PASS** |
| **T02** | Suite 1: `slotCollision` | 1.2: Rejects empty strings, whitespace, NaN, and invalid objects | `partitionKey` supplied as `""`, `"   "`, `NaN`, `false`, `{}` | Throws `PartitionKeyRequiredError`; prevents random fallback | INV-F01 | **PASS** |
| **T03** | Suite 1: `slotCollision` | 1.3: Deterministically maps identical keys to the same 16-slot OCC slot | Hashing arbitrary string/numeric keys multiple times | Produces identical `slot_i` ($i \in [0..15]$); 0% slot drift | INV-F01 | **PASS** |
| **T04** | Suite 1: `slotCollision` | 1.4: Pre-computes slot ID in outer scope for identical retry mapping | Driver retry loop simulation across transient conflicts | Derives `designatedSlotId` once prior to session; retries use identical slot | INV-F01, INV-F08 | **PASS** |
| **T05** | Suite 1: `slotCollision` | 1.5: Enforces transactional fence mutation against designated slot | In-session fence check inside `withRequiredTransaction` | Bumps `fenceEpoch` on `InstanceLeaseSlot`; fails closed if lease expired | INV-F02 | **PASS** |
| **T06** | Suite 2: `fenceConflict` | 2.1: markCommitting succeeds when barrierGeneration matches | Baseline pre-commit with valid expectedGeneration | Atomic CAS update succeeds; `$inc: { barrierGeneration: 1 }` | INV-F08 | **PASS** |
| **T07** | Suite 2: `fenceConflict` | 2.2: markCommitting fails closed on generation mismatch | Reconciler advances `barrierGeneration` while client is in-flight | Client's `markCommitting` matches 0 documents; returns `false` | INV-F08 | **PASS** |
| **T08** | Suite 2: `fenceConflict` | 2.3: Driver callback retry loop aborted on generation conflict | Transient write conflict triggers retry after generation bump | Retry callback fails predicate; rolls back without persisting zombie response | INV-F08, INV-F09 | **PASS** |
| **T09** | Suite 3: `causalBarrier` | 3.1: Majority acknowledgment captures BSON operationTime | `establishCausalBarrier` executes write with `w: 'majority'` | Captures valid BSON `operationTime` and `$clusterTime` timestamps | INV-F03 | **PASS** |
| **T10** | Suite 3: `causalBarrier` | 3.2: Session clock bridging advances reader session logical clocks | Fresh `ClientSession` created without prior causal history | `bridgeSessionToBarrier` calls `advanceOperationTime` and `advanceClusterTime` | INV-F04 | **PASS** |
| **T11** | Suite 3: `causalBarrier` | 3.3: Worker deposed failure throws WorkerDeposedError | Active worker epoch deposed by supervisor takeover | Barrier CAS matches 0 documents; throws `WorkerDeposedError` | INV-F03 | **PASS** |
| **T12** | Suite 3: `causalBarrier` | 3.4: Ambiguous barrier write throws AmbiguousBarrierError | Network socket drop / `wtimeout` during barrier write | Fails closed; throws `AmbiguousBarrierError`; halts negative reads | INV-F03, INV-F10 | **PASS** |
| **T13** | Suite 4: `ambiguousCommit` | 4.1: isUnknownTransactionCommitResult detects network drops/wtimeout | Error labeled `UnknownTransactionCommitResult`, timeout, or code 64 | Authoritative predicate returns `true`; distinguished from normal aborts | INV-F10 | **PASS** |
| **T14** | Suite 4: `ambiguousCommit` | 4.2: Intercepts ambiguous commit, arms quarantine, preserves S3 | Socket timeout thrown during `session.commitTransaction()` | Halts `release()`; arms 40s quarantine; leaves S3 intact; returns 503 Retry-After: 2 | INV-F10 | **PASS** |
| **T15** | Suite 5: `publicationIdentity` | 5.1: Pre-generated responseId remains identical across callback retries | Transient write conflict aborts attempt 1; retry executes attempt 2 | Attempt 1 and attempt 2 insert the exact same `_id: responseId` | INV-F11 | **PASS** |
| **T16** | Suite 5: `publicationIdentity` | 5.2: Idempotent replay with same Idempotency-Key returns 200 | Client retransmits identical payload with same `Idempotency-Key` | Fast-path finds committed response; returns `HTTP 200 OK` with existing `id` | INV-F11 | **PASS** |
| **T17** | Suite 5: `publicationIdentity` | 5.3: Compound unique index prevents duplicates & arbitrates races | Two concurrent transactions attempt to insert same `(formId, key)` | MongoDB raises `E11000 duplicate key`; loser aborts, cleans lease, returns winner | INV-F11 | **PASS** |
| **T18** | Suite 5: `publicationIdentity` | 5.4: Anonymous submissions (null key) do not collide | Two concurrent submissions to same form without idempotency keys | Partial unique index filters null; both succeed with distinct IDs | INV-F11 | **PASS** |
| **T19** | Suite 6: `ledgerAtomicity` | 6.1: 6-way session atomicity rolls back all mutations on abort | Simulated unhandled error right before commit | Form version, reservation, response, storage journal, slot fence all revert | INV-F09 | **PASS** |
| **T20** | Suite 6: `ledgerAtomicity` | 6.2: StorageJournal.commitInTransaction arms 7-day TTL & epoch++ | Form publication with uploaded attachments commits successfully | Journal records transition to `COMMITTED`, `vacuumAt: now + 7d`, `epoch: epoch + 1` | INV-F12 | **PASS** |
| **T21** | Suite 6: `ledgerAtomicity` | 6.3: performStagingCleanup arms 7-day TTL on PutObject records | Post-commit background task cleans staging keys from S3 | Staging S3 objects deleted; original `PUT_OBJECT` records armed with 7d `vacuumAt` | INV-F12 | **PASS** |
| **T22** | Suite 7: `workerSafety` | 7.1: Worker CAS claim protocol grants single worker lease | Two workers attempt concurrent claim on same `StorageJournal` op | Worker 1 claims (`RECONCILING`, `epoch++`); Worker 2 returns `null` | INV-F03 | **PASS** |
| **T23** | Suite 7: `workerSafety` | 7.2: 40s quarantine shields ambiguous records from premature sweeps | Journal record marked `AMBIGUOUS` with `quarantinedUntil = now + 40s` | Reconciler claims return `null`; candidate protected until quarantine expires | INV-F10 | **PASS** |
| **T24** | Suite 7: `workerSafety` | 7.3: Sweeper 5-tier classification ladder prevents false negatives | Sweeper evaluates candidate object against active DB references | Primary majority checks for Journal, Response, Reservation, Deletion Job | INV-F05 | **PASS** |
| **T25** | Suite 7: `workerSafety` | 7.4: saveCheckpoint persists checkpoint with majority write concern | Sweeper checkpoint written after prefix pagination batch | Persisted with `writeConcern: { w: 'majority' }`; safe against failover rollback | INV-F03 | **PASS** |

---

## 2. Test Execution Summary

- **Total Test Suites Executed:** 7
- **Total Scenarios Evaluated:** 25
- **Scenarios Passed:** 25 (100.0%)
- **Scenarios Failed:** 0 (0.0%)
- **Total Execution Duration:** 10.23 seconds
- **Engine:** Vitest v5.0.3 with MongoMemoryReplSet (Single-node WiredTiger Replica Set `rs0`)
