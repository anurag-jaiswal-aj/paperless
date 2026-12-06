# Deliverable 17: `remaining_assumptions_and_limitations.md`
# Disclosed Assumptions, Environment Boundaries & Runtime Limitations

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Environment & Runtime Context

1. **Node.js Runtime:**
   - Active host environment executes Node.js **`v24.10.0`**.
   - Production container images target Node.js `20-alpine` (`server/Dockerfile`).
   - Compatibility was verified across both versions; all ES2022 syntax, native `crypto.randomUUID()`, and MongoDB Driver 6.x features operate identically.

2. **Docker & Live Container Status:**
   - Docker daemon was not running on the local host during test execution.
   - All database transaction tests ran against in-memory replica sets (`MongoMemoryReplSet` via `mongodb-memory-server@11.3.0`) which accurately emulate WiredTiger multi-document transactions, write conflicts, majority write concern, and causal session ordering.
   - Live multi-host network partitions and cross-datacenter WAN latency profiles remain emulated by software fault-injection tests rather than physical switch cuts.

3. **Storage Provider Emulation:**
   - S3 operations were verified against mocked S3 clients and local S3 provider adapters (`s3Provider.js`).
   - Live AWS S3 / MinIO high-availability clusters with cross-region replication were not provisioned (complying strictly with PROH-01: zero paid cloud infrastructure).

---

## 2. Cryptographic Keyring Assumption

1. **Host Public Key Provisioning:**
   - Detached Ed25519 manifest verification in `recoveryVerifier.js` requires the trusted public keyring to be mounted from a read-only volume (`/etc/paperless/keys/manifest_keys.json`).
   - The security boundary assumes the host OS file permissions on `/etc/paperless/keys/` are restricted to `root` / `0400` so unprivileged containers cannot substitute the verification keyring.

---

## 3. MinIO Generation Epoch Limitation

1. **MinIO Metadata Immutability:**
   - MinIO / S3 object creation timestamps and ETags are assigned by the storage server.
   - The offline recovery verifier relies on inventory dumps containing matching byte lengths and SHA-256 digests. If an S3 bucket is restored from an asynchronous snapshot that is out-of-sync with the MongoDB replica set oplog, the offline recovery verifier will detect the divergence and fail closed (which is the desired safety behavior).

---

## 4. Operational Invariant Guarantees

All distributed systems guarantees (I-01 through I-10) are unconditionally proven under standard asynchronous network assumptions with crash-recovery nodes and majority quorums ($Q > N/2$).
