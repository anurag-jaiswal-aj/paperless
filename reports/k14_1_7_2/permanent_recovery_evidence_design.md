# Deliverable 9: `permanent_recovery_evidence_design.md`
# Domain 4: Permanent Recovery Evidence & Storage Provenance Architecture

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Architectural Objective

Establish a tamper-evident, crash-safe, and TTL-immune storage evidence subsystem that guarantees:
1. Every live object referenced by any database entity has a corresponding immutable cryptographic provenance record.
2. Every compensated or aborted storage mutation leaves a permanent audit tombstone.
3. Cold-restore verification can mathematically prove that no unjournaled or uncommitted object exists in storage and no committed attachment is missing.

---

## 2. Storage Evidence Lifecycle State Machine

```
                      +-------------------+
                      |   PUT_OBJECT      |
                      |  (Staging Upload) |
                      +---------+---------+
                                |
                                v
                      +-------------------+
                      |     CONFIRMED     |
                      |  (Staging Key)    |
                      +---------+---------+
                                |
                                v
                      +-------------------+
                      |   COPY_OBJECT     |
                      | (Final Key Promo) |
                      +---------+---------+
                                |
                                v
                      +-------------------+
                      |     CONFIRMED     |
                      |   (Final Key)     |
                      +---------+---------+
                                |
                   (Transactional Commit)
                                |
                                v
                      +===================+
                      |    COMMITTED      | <--- PERMANENT RETENTION
                      | (vacuumAt: null)  |      (TTL-IMMUNE)
                      +===================+
                                |
                 (Form/Response Deletion Cascade)
                                |
                                v
                      +-------------------+
                      |     TOMBSTONE     | <--- PERMANENT OR POLICY RETENTION
                      | (vacuumAt: null)  |      (DeleteObjects Recorded)
                      +-------------------+
```

---

## 3. Cryptographic Provenance Fields

Every `StorageJournal` record created during promotion encapsulates:
- `operationId`: Deterministic UUID identifying the atomic mutation attempt.
- `targetKey`: Exact S3 object key (`forms/:formId/responses/:fileId`).
- `sourceKey`: Exact S3 staging key (`staging/forms/:formId/:leaseId/:fileId`).
- `operationType`: `COPY_OBJECT` or `PUT_OBJECT`.
- `payloadHash`: SHA-256 digest of object contents computed during upload.
- `payloadSize`: Exact byte length of object contents.
- `etag`: S3 ETag returned by MinIO/AWS S3 upon confirmed write.
- `responseId`: MongoDB ObjectId of the associated response document.
- `formId`: MongoDB ObjectId of the target form.
- `status`: `COMMITTED` upon successful response publication transaction.
- `vacuumAt`: Explicitly `null`, disabling MongoDB TTLMonitor purge.

---

## 4. Atomic Cross-Store Commit Guarantees

In `server/src/controllers/responseController.js`, publication executes inside a MongoDB multi-document transaction with:
1. `Response.create([docData], { session })` inserting the submission document.
2. `SubmissionReservation.markCommitting(leaseId, fenceToken, session, undefined, expectedGeneration)` incrementing the fence state.
3. `StorageJournal.commitInTransaction(promotedFinalKeys, session)` setting `status: 'COMMITTED'` and `vacuumAt: null`.
4. Strict assertion: `commitRes.matchedCount === promotedFinalKeys.length`. If any final key was not confirmed or already modified, the transaction aborts with zero mutations committed.

---

## 5. Offline Recovery Verification (Stage D)

The offline verification engine (`recoveryVerifier.js`) consumes a synthetic or physical backup generation and enforces:
1. **MinIO Inventory to Journal Coverage:** Every object present in `minioInventory` under `forms/` must have a matching `COMMITTED` journal entry with matching SHA-256 hash and byte length.
2. **Journal to MinIO Inventory Existence:** Every `COMMITTED` journal entry must point to an existing object in `minioInventory`.
3. **Response Attachment Cross-Check:** Every attachment referenced in `mongoData.responses` must:
   - Exist in `minioInventory`.
   - Have a corresponding `COMMITTED` `StorageJournal` entry.

This eliminates all asymmetric data-loss or phantom-attachment pathways.
