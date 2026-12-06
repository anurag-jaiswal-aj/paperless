# Phase 2D.1K.14.1.7.6.1: Deliverable 13 — Quarantine Compatibility Analysis (40s vs 120s)

## 1. Source Definitions & Locations

An exhaustive audit of the codebase identified the exact definitions and scopes of the two quarantine windows:

| Constant | Exact Source Location | Subsystem Domain | Failure Mode Protected |
|:---|:---|:---|:---|
| **40 Seconds** (`40,000ms`) | `StorageService.js:351, 396`<br/>`storageJournal.js:15`<br/>`submissionReservationManager.js:32` | Remote S3/MinIO HTTP Storage Subsystem | Remote HTTP socket timeouts, network resets, and ambiguous PutObject completions. |
| **120 Seconds** (`120,000ms`) | `backupConfig.js:45`<br/>`quiescenceService.js:84`<br/>`prefixSweepService.js:125` | Distributed Transaction Coordinator & Backup Quiescence Subsystem | MongoDB replica set multi-document ACID commit ambiguity (WiredTiger commit timeout / CSOT). |

## 2. Derivation & Failure Domain Independence

1. **40-Second Derivation**:
   - `S3_DEFAULT_TIMEOUTS.UPLOAD_TIMEOUT_MS = 30000ms` (30 seconds).
   - TCP drain and socket teardown buffer = 10,000ms (10 seconds).
   - Total cooling-off quarantine = **40,000ms** (40 seconds).
   - This ensures that if an S3 upload command times out locally, any late-arriving packets buffered in transit or in the S3 proxy finish writing to S3 before the reconciler investigates.
2. **120-Second Derivation**:
   - WiredTiger transaction reaper threshold + MongoDB replica-set failover election window ($\approx 30\text{s}$) + backup quiescence safety factor = **120,000ms** (120 seconds).

## 3. Compatibility & Anti-Destruction Invariant Proof

The central question addressed:
> *Can a storage-level 40-second quarantine permit destructive deletion while a related transaction remains quarantined for 120 seconds?*

**Conclusive Finding: NO. Destructive deletion is mathematically impossible.**

### Architectural Proof:
1. **Passage of Time Alone Never Authorizes Deletion**:
   - The expiration of `quarantinedUntil` merely permits the background reconciler or sweep service to *inspect* the candidate object.
   - It does **not** permit deletion.
2. **Affirmative Database Verification Gate**:
   - When `StorageReconciliationService` evaluates an expired `AMBIGUOUS` record:
     - **Tier 1 Check**: It queries MongoDB with primary read preference and majority read concern to check if a committed `Response` references the key. If found, it promotes to `CONFIRMED`.
     - **Tier 2 Check**: It checks whether an active `SubmissionReservation` holds the staging key. If found, it **extends the quarantine** past the reservation expiry.
     - **Tier 3 Check**: Only if NO committed response and NO active reservation exists does the worker verify its monotonic lease and perform a safe orphan sweep.
3. **No Previous Quarantine Was Shortened**:
   - The 120-second quiescence watchdog timeout in `quiescenceService.js` and ambiguous commit transaction timeout in `dbTransaction.js` were strictly preserved.
   - The 40-second storage quarantine is specific to S3 write-ahead journal records and has operated safely across all previous phases.
