# Phase 2D.1K.14.1.7.5: Deliverable 11 — Adversarial Test Results

## 1. Overview and Execution Summary

To rigorously validate the remediation of Finding CF-01 (Single-Read Upload Stream Remediation) and eliminate the Time-Of-Check to Time-Of-Use (TOCTOU) double-read vulnerability, a dedicated adversarial test suite was implemented in:
`server/src/controllers/uploadToctouAndProvenance.test.js`

The suite was executed in an isolated replica-set environment using Vitest.

### Test Results
- **Test File**: `src/controllers/uploadToctouAndProvenance.test.js`
- **Total Tests**: 8
- **Passed**: 8 (100%)
- **Failed**: 0
- **Duration**: 2.75s

```
 ✓ src/controllers/uploadToctouAndProvenance.test.js (8 tests) 2747ms
   ✓ Phase 2D.1K.14.1.7.5: Upload TOCTOU, Single-Pass Stream Provenance & Adversarial Verification Suite (8)
     ✓ T01: Disk-backed file upload hashes the exact uploaded chunks without secondary disk reads 204ms
     ✓ T02: Buffer-backed upload preserves exact size and SHA-256 hash 27ms
     ✓ T03: Empty file (0 bytes) computes standard empty SHA-256 at storage layer and rejects at HTTP controller 41ms
     ✓ T06: Source stream error prevents metadata finalization and leaves zero committed records 27ms
     ✓ T07: Upload consumer network failure triggers AMBIGUOUS status with durable quarantine 32ms
     ✓ T13: Multiple sequential uploads generate independent hashes and isolated staging keys 244ms
     ✓ T21: Staging upload propagates exact size and hash to CopyObject and survives staging cleanup in recoveryVerifier 146ms
     ✓ T25: Destination record with corrupt payloadHash fails closed with JOURNAL_PAYLOAD_HASH_MISMATCH 19ms
```

---

## 2. Test Case Analysis

### T01: Single-Read Disk Upload and Exact Byte Identity
- **Objective**: Prove that a disk-backed upload reads the file on disk exactly once, computing the SHA-256 hash and byte size during that single stream pass, and never performs secondary `fs.promises.readFile` reads.
- **Verification Mechanism**: Spies on `fs.promises.readFile` and `fs.createReadStream`. Asserts 0 secondary reads on the uploaded payload and exactly 1 `createReadStream` invocation by the upload pipeline.
- **Outcome**: **PASSED**. Staging and destination `StorageJournal` records recorded exact `payloadSize` (131,105 bytes) and exact SHA-256 hash matching the uploaded content.

### T02: Buffer-Backed Upload Provenance
- **Objective**: Verify that in-memory buffer uploads retain exact size and SHA-256 cryptographic identity through the storage journal.
- **Verification Mechanism**: Direct `storageService.uploadFile()` with `returnMetadata: true`.
- **Outcome**: **PASSED**. Metadata returned synchronously matches journal `CONFIRMED` status record.

### T03: Empty File (0 Bytes) Boundary Handling
- **Objective**: Verify handling of 0-byte uploads at both the storage service and HTTP controller layers.
- **Verification Mechanism**: Storage service computes standard empty SHA-256 (`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`), while HTTP submission fails closed with status 400 (`unrecognized file signature`).
- **Outcome**: **PASSED**.

### T06: Source Stream Error Fail-Closed
- **Objective**: Verify that an error emitted by the source stream (e.g. `EIO`, disk read failure) aborts the upload, rejects cleanly, and prevents any `CONFIRMED` or `COMMITTED` journal entry.
- **Verification Mechanism**: Errored stream injected into `uploadFile()`.
- **Outcome**: **PASSED**. No confirmed journal records created; system fails closed.

### T07: Upload Consumer Network Failure & Ambiguity Quarantine
- **Objective**: Verify that if the destination storage consumer fails abruptly (e.g. `ECONNRESET`), the journal entry enters `AMBIGUOUS` state with a durable quarantine timestamp.
- **Verification Mechanism**: Mocked S3 rejection.
- **Outcome**: **PASSED**. Journal record updated to `AMBIGUOUS` with `quarantinedUntil` timestamp set 40 seconds into the future.

### T13: Sequential Uploads & Isolation
- **Objective**: Verify that multiple sequential submissions for the same form generate distinct, isolated staging keys and independent cryptographic hashes.
- **Verification Mechanism**: Two sequential submissions with different payloads.
- **Outcome**: **PASSED**. Both submissions received isolated staging keys and distinct, verified hashes in `COMMITTED` journal entries.

### T21: Staging Upload to CopyObject Provenance & Post-Cleanup Verification
- **Objective**: Verify that metadata captured during staging upload propagates to the canonical destination `CopyObject` operation, allowing `recoveryVerifier.js` to pass even after staging files are pruned from the S3 inventory.
- **Verification Mechanism**: Live HTTP submission followed by synthetic recovery set verification using `verifyRecoverySet()`.
- **Outcome**: **PASSED**. Verifier returned `DECISION_OUTCOMES.PASS` with 0 errors.

### T25: Corrupt Destination Metadata Fail-Closed
- **Objective**: Prove that `recoveryVerifier.js` strictly fails closed if a destination `CopyObject` record's `payloadHash` does not match the actual inventory byte hash.
- **Verification Mechanism**: Tampered `payloadHash` in `storage_operations.json`.
- **Outcome**: **PASSED**. Verifier returned `DECISION_OUTCOMES.FAIL` with diagnostic code `JOURNAL_PAYLOAD_HASH_MISMATCH`.
