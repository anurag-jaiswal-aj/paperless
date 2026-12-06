# Phase 2D.1K.14.1.7.4 — Deliverable 16: Remaining Assumptions & Production Limitations

**Document Identifier:** `reports/k14_1_7_4/remaining_assumptions_and_limitations.md`  
**Phase:** 2D.1K.14.1.7.4 (CopyObject Recovery Provenance & Historical Journal Retention Remediation)  
**Execution Mode:** Production Implementation & Forensic Closure  
**Timestamp:** 2026-11-25T10:55:00+05:30  

---

## 1. Remaining Assumptions

1. **Operational Migration Execution Requirement:**
   - The operational migration script (`db.storage_operations.updateMany({ status: 'COMMITTED', vacuumAt: { $ne: null } }, { $set: { vacuumAt: null } })`) has been fully designed, audited, and mathematically verified as idempotent.
   - Under strict constraint **PROH-01**, this migration was **NOT executed** during this phase. It remains the responsibility of production database operators to execute the migration script during a scheduled maintenance window after deploying the K.14.1.7.4 code.

2. **MongoDB Replica Set Prerequisite:**
   - Causal write fencing, majority lease updates, and transactions require an active MongoDB replica set (`--replSet`). Standalone MongoDB instances do not support transactions or change streams.

3. **S3 / MinIO Object Immutability:**
   - The recovery verifier assumes storage objects identified by immutable keys are not modified in-place behind the journal's back. Object versioning and conditional object creation further enforce this guarantee.

---

## 2. Production Limitations & Boundary Scope

1. **Storage Deletion Tombstone Retention:**
   - Ephemeral tombstones (e.g. 7-day deletion records, 24-hr abandoned reservations) continue to rely on `idx_storage_journal_ttl_vacuum`. This is intentional by design to prevent unbounded disk growth for transient operations.

2. **Large File Upload Memory Bounds:**
   - Files uploaded to Paperless are bounded by Multer limits (`maxUploadFileSize = 10MB` by default). Reading files into memory for SHA-256 calculation is safe and bounded. Uploads exceeding several gigabytes should utilize chunked streaming or S3 multipart uploads.
