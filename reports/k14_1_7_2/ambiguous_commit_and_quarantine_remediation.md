# Deliverable 6: `ambiguous_commit_and_quarantine_remediation.md`
# Domain 3 Remediation: Ambiguous Commit, CSOT, and Durable Quarantine Safety

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Vulnerability Diagnosis (K.14.1.7.1 Finding)

In K.14.1.7, commit timeout handling suffered from critical classification and quarantine race conditions:
1. **CSOT Commit Timeout Misclassification:** `withRequiredTransaction` configures `timeoutMS: 10000` (`dbTransaction.js:327`), but `isUnknownTransactionCommitResult()` only matched `MongoNetworkTimeoutError` and `MongoWriteConcernError`, missing `MongoOperationTimeoutError` (MongoDB driver's Client-Side Operation Timeout error) and `ECONNABORTED`. This caused CSOT commit timeouts to fall through to `SubmissionReservationManager.release()`, destroying S3 staging files for transactions that committed on the primary.
2. **Premature Sweeping of Quarantined Reservations:** `sweepAbandonedReservations` Part 1 (`submissionReservationManager.js:850-886`) searched for expired `active` and `committing` reservations without checking `quarantinedUntil`. If a transaction entered ambiguous commit quarantine, the sweeper could transition it to `abandoned` and decrement `Form.activeSubmissions` prematurely.
3. **Unguarded `Response.exists` Queries:** `sweepAbandonedReservations:927, 1043` executed `Response.exists` without `{ readPreference: 'primary', readConcern: { level: 'majority' } }`.
4. **Missing Retry Identifiers on HTTP 503:** When returning HTTP 503 `TRANSACTION_COMMIT_AMBIGUOUS`, the server omitted server-assigned retry correlation IDs for clients that omitted `Idempotency-Key`.
5. **Orphaned Reservation Sweep Race:** `formController.js:2165` deleted reservations for missing forms without checking `quarantinedUntil`.

---

## 2. Implemented Remediation

### 2.1 CSOT and Network Error Recognition in `isUnknownTransactionCommitResult`
In `server/src/utils/dbTransaction.js:48-78`:
```javascript
// 2. Specific Mongo error classes/names (including CSOT MongoOperationTimeoutError)
const errName = error.name || '';
const causeName = error.cause?.name || '';
if (
  errName === 'MongoOperationTimeoutError' ||
  causeName === 'MongoOperationTimeoutError' ||
  errName === 'MongoNetworkTimeoutError' ||
  causeName === 'MongoNetworkTimeoutError' ||
  errName === 'MongoWriteConcernError' ||
  causeName === 'MongoWriteConcernError'
) {
  return true;
}

// 3. Error codes: 64 = WriteConcernFailed / wtimeout, network socket codes
const code = error.code || error.cause?.code;
if (code === 64 || code === 'WriteConcernFailed') {
  return true;
}
const socketCodes = ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ESOCKETTIMEDOUT', 'ECONNABORTED'];
if (socketCodes.includes(code)) {
  return true;
}

// 4. Message inspection for commit ambiguity signatures
const msg = `${error.message || ''} ${error.cause?.message || ''}`;
if (
  /UnknownTransactionCommitResult/i.test(msg) ||
  /timed out waiting for write concern/i.test(msg) ||
  /operation.*timed out/i.test(msg) ||
  /timeoutms/i.test(msg) ||
  /wtimeout/i.test(msg) ||
  /connection.*closed/i.test(msg) ||
  /socket hang up/i.test(msg)
) {
  return true;
}
```

### 2.2 Quarantine Protection in `sweepAbandonedReservations` Part 1
In `server/src/utils/submissionReservationManager.js:850-886`:
Query and atomic `findOneAndUpdate` now explicitly require:
`$or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }]`.
Actively quarantined reservations (`quarantinedUntil > now`) are never swept to `abandoned`.

### 2.3 Majority Read Concern on Existence Barriers
In `server/src/utils/submissionReservationManager.js:932` and `1048`:
All `Response.exists` checks in Part 2 now enforce:
`.setOptions({ readPreference: 'primary', readConcern: { level: 'majority' } })`.

### 2.4 Server-Assigned Retry Identity on HTTP 503
In `server/src/controllers/responseController.js:847-862`:
```javascript
res.setHeader('Retry-After', '2');
if (idempotencyKey) {
  res.setHeader('Idempotency-Key', idempotencyKey);
}
return res.status(503).json({
  success: false,
  code: 'TRANSACTION_COMMIT_AMBIGUOUS',
  message:
    'Submission processing timed out with an unconfirmed transaction outcome. Please retry with the same idempotency key.',
  retryable: true,
  idempotencyKey: idempotencyKey || null,
  leaseId,
  publicationAttemptId
});
```

### 2.5 Quarantine Protection in Form Deletion Sweeps
In `server/src/controllers/formController.js:2165`:
`SubmissionReservation.find({ formId: deadId, $or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }] })` protects in-flight ambiguous commit reservations during form cleanup.
