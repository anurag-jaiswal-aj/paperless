# Deliverable 18: `remaining_assumptions_and_limitations.md`
# Phase 2D.1K.14.1.7.1 — Remaining Assumptions & Limitations

**Document ID:** `remaining_assumptions_and_limitations.md`  
**Status:** `SOURCE-VERIFIED` / `UNVERIFIED`  

---

## 1. Environment & Test Limitations Observed
1. **Docker Daemon Not Running:** Neither `mongo:7.0` (`rs0`) nor `minio` containers were running during this audit (`docker ps` failed to connect to `/Users/anurag/.docker/run/docker.sock`). All database tests ran against single-node `MongoMemoryReplSet` (`count: 1`, `mongodb-memory-server@11.3.0`).
2. **Single-Node Replica Set Blind Spot:** `count: 1` cannot reproduce real secondary replication lag, real multi-node `wtimeout`, or primary-stepdown elections.
3. **Mocked Object Storage:** MinIO/S3 operations in `causalFence` suites were mocked; remote S3 termination guarantees and late-PUT network behavior remain `UNVERIFIED` against live MinIO.
4. **Node.js Version Discrepancy:** K.14.1.7 reported `Node.js v20.x`; actual installed runtime is `Node.js v24.10.0`.
5. **Parallel Test Timing Flakiness:** `quiescenceDisconnectDrain.test.js` (Scenarios 7 and 10) failed under parallel Vitest worker contention (`sleep(40)`/`sleep(250)`), passing `11/11` only when run in isolation.

## 2. Residual Architectural Assumptions
- MongoDB `writeConcernMajorityJournalDefault: true` is assumed because `j: true` is omitted in `causalBarrierService.js:104` and `appWorker.js`.
- S3 read-after-write consistency is assumed, though a 40s wall-clock quarantine cannot prove termination of an in-flight remote `PutObject` or `CopyObject`.
