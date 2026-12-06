# Phase 2D.1K.14.1.7.6.1: Deliverable 14 — Journal & Recovery Invariant Audit

## 1. StorageJournal Invariants

1. **`DISPATCHED` Flexibility**: In `StorageService.js:316–334`, `payloadSize: null` and `payloadHash: null` are recorded for streaming payloads prior to remote completion.
2. **`CONFIRMED` Sealing**: In `StorageService.js:406–420`, `payloadSize` and `payloadHash` from `transform` are atomically persisted alongside remote `etag` via `StorageJournal.updateOne()`.
3. **Fail-Closed on Error**: Any stream error or transport failure transitions the record to `status: AMBIGUOUS` with `quarantinedUntil = now() + 40000ms`. The record never reaches `CONFIRMED`.
4. **CopyObject Provenance**: `responseController.js:680–695` passes verified `payloadSize` and `payloadHash` to `copyFile`, binding metadata directly to the canonical destination record.

## 2. Recovery Verifier Invariants

1. **Stage C Strictness**: `recoveryVerifier.js` checks that all storage journal records in the backup archive are in terminal states (`COMMITTED` or `COMPENSATED`). In-flight or unconfirmed operations cause fail-closed rejection.
2. **Stage D Strictness**: Evaluates canonical objects against MinIO inventory strictly for operations in `COMMITTED` status. Because CopyObject records retain explicit size and hash, Stage D passes cleanly even after staging objects are swept (verified by Test `T21`).
3. **Zero Verifier Weakening**: Not a single assertion or validation rule in `recoveryVerifier.js` was modified or relaxed.
