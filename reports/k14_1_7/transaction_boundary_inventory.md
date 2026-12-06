# Phase 2D.1K.14.1.7: Transaction Boundary Inventory

**Phase:** Phase 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Execution Timestamp:** 2026-11-24T22:35:25+05:30  
**Authority:** Principal Implementation Engineer  

---

## 1. Executive Summary

This inventory documents all operations participating in the publication transaction boundary (`server/src/controllers/responseController.js:688-790`) and verifies session propagation and retry safety.

---

## 2. Core Publication Transaction Boundary Table

| Operation | Target Collection | Code Location | Same Session? | Same Transaction? | Retry-Safe? | Rollback Fate-Sharing |
|---|---|---|---|---|---|---|
| **Form OCC Lock** | `forms` | `responseController.js:712-728` | **YES** (`session`) | **YES** (WiredTiger Multi-Doc) | **YES** | Throws 409 if version mismatch; aborts transaction |
| **Reservation Pre-Commit** | `submissionreservations` | `responseController.js:731-736` | **YES** (`session`) | **YES** (WiredTiger Multi-Doc) | **YES** | Atomic status transition to `committing` |
| **Response Insert** | `responses` | `responseController.js:742-754` | **YES** (`session`) | **YES** (WiredTiger Multi-Doc) | **YES (with pre-computed _id)** | Inserts logical document with unique idempotencyKey |
| **Reservation Finalize** | `submissionreservations` | `responseController.js:764-767` | **YES** (`session`) | **YES** (WiredTiger Multi-Doc) | **YES** | Atomic status transition to `finalized` |
| **StorageJournal Confirmation** | `storageJournal` | `responseController.js:770-787` | **YES** (`session`) | **YES** (WiredTiger Multi-Doc) | **YES** | Idempotent `updateMany` to `COMMITTED` |
| **Instance Lease Fence Mutation** | `instanceleaseslots` | `dbTransaction.js:256-259` | **YES** (`session`) | **YES** (WiredTiger Multi-Doc) | **YES** | In-session `$inc: { fenceEpoch }` on designated slot |

---

## 3. External Operations (Decoupled from Transaction)

1. **Pre-Transaction S3 Staging Uploads (`PutObject`):**
   - Tracked via `StorageJournal` (`status: 'DISPATCHED' -> 'CONFIRMED'`) with `{ session: null }` (Write-Ahead Log).
   - If publication transaction aborts, background reconciler sweeps staged keys after reservation expiry.
2. **Pre-Transaction S3 Promotion (`CopyObject`):**
   - Tracked via `StorageJournal` (`status: 'DISPATCHED' -> 'CONFIRMED'`) with `{ session: null }`.
   - Promoted to `COMMITTED` inside the transaction session (Op 5).
3. **Post-Transaction Staging Cleanup (`DeleteObject`):**
   - Decoupled via `setImmediate` task (`SubmissionReservationManager.performStagingCleanup`).
   - Only deletes temporary `staging/` keys; canonical promoted keys are never deleted.
