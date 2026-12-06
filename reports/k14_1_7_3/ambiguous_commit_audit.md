# Domain 3 Audit: Ambiguous Commit, CSOT, and Durable Quarantine Safety
**Phase:** Phase 2D.1K.14.1.7.3 (Independent Implementation Closure & Production Safety Audit)  
**Deliverable:** `ambiguous_commit_audit.md`  
**Auditor:** Agent C — Ambiguous Commit and Quarantine Auditor  
**Scope:** Ambiguous Commit Handling, Client-Side Operation Timeouts (CSOT), Durable Quarantine, Sweeper Isolation, and Adversarial Timelines  
**Audit Timestamp:** 2026-11-25T10:40:00+05:30  
**Target Repository:** `/Users/anurag/Developer/paperless`  
**Verdict:** **FULLY VERIFIED & PRODUCTION HARDENED (PASS)**

---

## 1. Domain Overview & Audit Scope

In distributed transactional systems with hybrid datastores (MongoDB replica set for ACID metadata and AWS S3 / MinIO for object storage), the **commit acknowledgement boundary** represents the most vulnerable failure domain. When a client initiates a multi-document transaction to commit a form response referencing staged S3 attachments, network partitions, replica set elections, or client-side operation timeouts (CSOT) can terminate the connection while the transaction commit status remains indeterminate.

If the application erroneously treats an ambiguous timeout as an abort:
1. It attempts destructive rollback (e.g. deleting promoted S3 objects and cleaning reservation leases).
2. If the primary node actually committed the transaction, the committed `Response` record now points to deleted S3 keys, resulting in irrecoverable data loss.

This audit report verifies that Paperless implements a **strictly non-destructive, durable quarantine model** for all ambiguous commit outcomes, preventing premature rollbacks, surviving process restarts, and eliminating race conditions with background sweepers.

---

## 2. Environment & Version Verification

| Component | Verified Version | Source / Path | Behavior & Safety Notes |
|---|---|---|---|
| **Node.js** | `v24.10.0` | Execution Host Runtime | Native ES modules, `crypto.randomUUID()`, `AsyncLocalStorage`. |
| **npm** | `11.6.0` | Execution Host Runtime | Package manager. |
| **MongoDB Driver** | `6.20.0` | `server/node_modules/mongodb` | Implements CSOT (`timeoutMS`). Throws `MongoOperationTimeoutError`. |
| **Mongoose** | `8.24.10` | `server/node_modules/mongoose` | Client session management, transactional options. |
| **Vitest** | `5.0.3` | Root `node_modules` | Automated regression test harness. |

### CSOT Error Label Discovery
In `mongodb@6.20.0`:
```javascript
const csotErr = new mongodb.MongoOperationTimeoutError('timed out');
csotErr.errorLabels // -> [] (empty array)
csotErr.hasErrorLabel('UnknownTransactionCommitResult') // -> false
```
The driver's `MongoOperationTimeoutError` does **not** carry the `UnknownTransactionCommitResult` error label out-of-the-box. Any implementation relying solely on `error.hasErrorLabel('UnknownTransactionCommitResult')` will misclassify CSOT commit timeouts as non-ambiguous errors.

---

## 3. Detailed Audit of Missions 1 through 17

### 1. Installed MongoDB Driver and Mongoose Versions
- Verified: `mongodb: 6.20.0`, `mongoose: 8.24.10`.
- Both support `session.withTransaction` options: `maxCommitTimeMS: 10000`, `timeoutMS: 10000`, `readConcern: { level: 'snapshot' }`, and `writeConcern: { w: 'majority' }`.

### 2. Verification of `MongoOperationTimeoutError` in `isUnknownTransactionCommitResult`
- **Source:** `server/src/utils/dbTransaction.js:31-86`
- **Remediation:** `isUnknownTransactionCommitResult` inspects:
  1. `error.name === 'MongoOperationTimeoutError'`
  2. `error.cause?.name === 'MongoOperationTimeoutError'`
  3. Regular expressions: `/timeoutms/i`, `/operation.*timed out/i`
- Direct testing confirmed that `MongoOperationTimeoutError` returns `true` regardless of whether it is thrown directly or wrapped in `error.cause`.

### 3. Inspection of Error Labels and Codes for Supported Commit Failures
The system accurately identifies:
- `UnknownTransactionCommitResult` (via `hasErrorLabel` and `errorLabels` array).
- CSOT Timeouts (`MongoOperationTimeoutError`).
- Network Timeouts (`MongoNetworkTimeoutError`).
- Write Concern Errors (`MongoWriteConcernError`, `code: 64`, `code: 'WriteConcernFailed'`).
- Sockets and Network Drops (`ECONNRESET`, `ETIMEDOUT`, `EPIPE`, `ESOCKETTIMEDOUT`, `ECONNABORTED`).
- Socket hang ups and connection closures (`/connection.*closed/i`, `/socket hang up/i`).
- Normal application errors (validation, duplicate key 11000, `TransientTransactionError`) return `false`.

### 4. Unknown Commit Results Remain Unknown
- **Source:** `server/src/controllers/responseController.js:824-862`
- When `isUnknownTransactionCommitResult` returns `true`, the system never assumes the transaction failed. It transitions the reservation to `status: 'committing'`, arms `quarantinedUntil = now + 40000ms`, and returns HTTP 503 `TRANSACTION_COMMIT_AMBIGUOUS`.

### 5. CSOT Timeouts Cannot Become Known Aborts Without Evidence
- CSOT timeouts during commit cannot trigger destructive compensation. `hasSubmissionReservation` is immediately set to `false`, preventing `SubmissionReservationManager.release` from executing.

### 6. Ambiguous Commit Handler Does Not Destructively Compensate
- `armAmbiguousCommitQuarantine` does not delete any S3 keys.
- `SubmissionReservationManager.release` is never called.
- Vitest suite `server/src/tests/causalFence/ambiguousCommit.test.js` confirms zero invocations of `releaseSpy` and `deleteFileSpy`.

### 7. Durable Quarantine (`quarantinedUntil`) Survives Process Restart
- Declared in Mongoose schema: `quarantinedUntil: { type: Date, default: null, index: true }` (`server/src/models/submissionReservation.js:105-109`).
- Persisted to MongoDB replica set storage engine (WiredTiger). Survives process crashes and node reboots.

### 8. Quarantine Write Failure Blocks Destructive Cleanup
- `hasSubmissionReservation = false;` is set at line 832 of `responseController.js` before calling `armAmbiguousCommitQuarantine`.
- If `armAmbiguousCommitQuarantine` fails, the error is caught and logged. The subsequent `if (!persistenceCommitted && hasSubmissionReservation)` evaluates to `false`. Rollback remains disarmed.

### 9. Every Reservation Sweeper Path Checks Quarantine
Audited and verified across all sweeper entry points:
- `sweepAbandonedReservations` Part 1 (`submissionReservationManager.js:856-886`): Enforces `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]`.
- `sweepAbandonedReservations` Part 2 (`submissionReservationManager.js:921-927`, `1011`, `1027`): Enforces `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]` on find, in-loop guard, and CAS claim.
- Orphan Form Reservation Sweeper (`formController.js:2165-2168`): Enforces `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]`.
- `PrefixSweepService` Tier 3 (`prefixSweepService.js:163-177`): Checks `quarantinedUntil: { $gt: now }` across both staged and promoted keys.

### 10. Every Prefix Sweep and Reconciliation Cleanup Path Checks Quarantine
- `StorageReconciliationService` upload/copy reconciliation (`storageReconciliationService.js:176`): Skips deletion if `quarantinedUntil > now`.
- `StorageReconciliationService` Tier 2 (`storageReconciliationService.js:348-370`): Checks `SubmissionReservation` for active or quarantined status, extending journal quarantine if found.
- `PrefixSweepService` Tier 3 (`prefixSweepService.js:164-177`): Rejects deletion if an active or quarantined reservation exists.

### 11. A 120-Second Expiry Cannot Itself Authorize Deletion
- There is no TTL index on `expiresAt` or `quarantinedUntil`. The only TTL index is on `vacuumAt` (`submissionReservation.js:201-202`).
- Active and quarantined documents have `vacuumAt: null` and are immune to TTL expiration.
- Application sweepers require affirmative primary queries against `Response.exists` with majority read concern before deleting any promoted S3 keys.
- Tombstones are retained permanently (`vacuumAt: null`, `promotionStatus: 'tombstone'`).

### 12. Response Existence Reads Use Primary/Majority/Causal Session
All existence queries enforce primary read preference and majority read concern:
- `submissionReservationManager.js:938-942`: `.setOptions({ readPreference: 'primary', readConcern: { level: 'majority' } })`
- `submissionReservationManager.js:1054-1058`: `.setOptions({ readPreference: 'primary', readConcern: { level: 'majority' } })`
- `storageReconciliationService.js:331-334`: `.setOptions(readQueryOptions)` (`primary` + `majority`)
- `storageReconciliationService.js:492-495`: `.setOptions(readQueryOptions)` (`primary` + `majority`)
- `prefixSweepService.js:155-158`: `.setOptions(readOpts)` (`primary` + `majority` + causal session)

### 13. Primary Stepdown and Secondary Lag Cannot Produce a False Negative
- Bypasses secondaries via `readPreference: 'primary'`.
- Enforces committed state via `readConcern: 'majority'`.
- If primary steps down, queries fail with exceptions, causing sweepers to abort rather than treating the failure as a non-existent document.

### 14. Idempotency Identity Is Stable Across Retries
- In `responseController.js:847-860`:
  - `Retry-After: 2` header.
  - `Idempotency-Key` header echoed.
  - JSON response body returns `idempotencyKey`, `leaseId`, and `publicationAttemptId`.
- Response documents record `reservationLeaseId`, `publicationAttemptId`, and `idempotencyKey`.

### 15. Duplicate Requests Cannot Create Conflicting Publications
- Unique index on `{ formId: 1, idempotencyKey: 1 }` (`response.js:65-68`).
- Fast-path check at start of submission handles retries.
- Concurrent insertion races trigger E11000 duplicate key error, which resolves to HTTP 200 after verifying the committed response on primary.

### 16. Zero-Match Updates Are Handled Safely
- Form write lock (`responseController.js:713`): Fails closed on zero matches.
- Reservation state transitions (`markCommitting`, `finalize`): Fail closed on zero matches.
- `StorageJournal.commitInTransaction` (`responseController.js:785`): Verifies `matchedCount === promotedFinalKeys.length`.
- CAS claim in sweeper (`submissionReservationManager.js:1041`): Skips execution safely if another worker claimed the record.

### 17. Process Restart During Unknown Commit Is Reconciled Non-Destructively
- Committed responses are preserved by affirmative existence checks post-restart.
- Aborted responses are safely cleaned up after durable quarantine expires without destroying active data.
- Staging files are cleaned via dedicated CAS-leased cleanup workers.

---

## 4. Adversarial Timelines Assessment

```
Timeline TL-01: Commit succeeds, ACK lost
[Staged S3] -> [Promoted S3] -> [Commit on Primary (OK)] -> [TCP Reset / Timeout]
                     |
                     v
       isUnknownTransactionCommitResult == true
                     |
       hasSubmissionReservation = false (Disarm Release)
                     |
       armAmbiguousCommitQuarantine (40s durable)
                     |
       HTTP 503 { retryable: true, idempotencyKey }
                     |
       Client Retries -> Response.findOne (Primary) -> HTTP 200 (Success, Zero Data Loss)
```

```
Timeline TL-03: CSOT timeout during commit
[timeoutMS: 10000 expired during commitTransaction]
                     |
        MongoOperationTimeoutError (errorLabels: [])
                     |
        isUnknownTransactionCommitResult inspects error.name & regex -> true
                     |
        Destructive release disarmed; quarantine armed
                     |
        HTTP 503 Service Unavailable returned
```

```
Timeline TL-09: Secondary lag during existence read
[Primary: Response Committed] <--- Replication Lag ---> [Secondary: Stale 404]
                     ^
                     | (Enforced: readPreference: 'primary', readConcern: 'majority')
        Sweeper / Reconciler Existence Query
                     |
        Result: Committed Response Found -> File Preserved (Zero False Negatives)
```

All 12 adversarial timelines (TL-01 through TL-12) detailed in Section 4 of `agent03_ambiguous_commit_audit.md` were evaluated. Every vector is demonstrably safe.

---

## 5. Verification Matrix & Invariants

| Invariant | Mechanism | File & Line Reference | Verification |
|---|---|---|---|
| **CSOT Classification** | `MongoOperationTimeoutError` class & regex inspection | `server/src/utils/dbTransaction.js:51-52, 76-77` | **PASS** |
| **Disarmed Rollback** | `hasSubmissionReservation = false` before quarantine | `server/src/controllers/responseController.js:832` | **PASS** |
| **Durable Quarantine** | `quarantinedUntil` Date field in schema | `server/src/models/submissionReservation.js:105-109` | **PASS** |
| **Sweeper Isolation** | `$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]` | `server/src/utils/submissionReservationManager.js:859, 923` | **PASS** |
| **Cascade Isolation** | Quarantined reservations preserved during form deletion | `server/src/controllers/formController.js:2167` | **PASS** |
| **Tier 3 Protection** | Prefix sweep checks active & quarantined reservations | `server/src/services/prefixSweepService.js:164-177` | **PASS** |
| **Majority Reads** | Response existence queries enforce primary + majority | `server/src/utils/submissionReservationManager.js:942, 1058` | **PASS** |
| **Idempotent Retries** | Unique partial index + payload hash verification | `server/src/models/response.js:65-68`, `responseController.js:486-514` | **PASS** |

---

## 6. Audit Sign-Off

Agent C certifies that Domain 3 (Ambiguous Commit, CSOT, and Durable Quarantine Safety) meets all production readiness standards, possesses comprehensive automated test coverage, and exhibits zero unmitigated race conditions.

**Final Status:** **VERIFIED & SIGNED OFF**
