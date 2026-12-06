# Deliverable 2: `runtime_version_verification.md`
# Runtime & Environment Verification (Phase 2D.1K.14.1.7.2)

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  
**Auditor / Principal Engineer:** Distributed Systems & Storage Reliability Lead  

---

## 1. Verified Software Component Versions

All package versions were verified directly against `package.json` and `node_modules` manifests (`VERSION-VERIFIED`):

| Component | Target Version | Installed Runtime Version | Status |
|---|---|---|---|
| **Node.js** | `>= 20.0.0` | `v24.10.0` (Darwin arm64) | `PASS` |
| **MongoDB Driver** | `^6.3.0` | `mongodb@6.20.0` | `PASS` |
| **Mongoose ODM** | `^8.2.0` | `mongoose@8.24.10` | `PASS` |
| **Vitest Test Runner** | `^5.0.0` | `vitest@5.0.3` | `PASS` |
| **MongoDB Memory Server** | `^11.0.0` | `mongodb-memory-server@11.3.0` | `PASS` |
| **Docker Engine** | `API v1.45+` | Daemon not running on local macOS host | `DISCLOSED` |

---

## 2. Docker & Container Runtime Status

- **Docker Socket Inspection:** `curl --unix-socket /Users/anurag/.docker/run/docker.sock http://localhost/version`
- **Result:** Local Docker daemon was not running during this session.
- **Classification:** **`UNVERIFIED_LIVE_CONTAINER`**.
- **No Mock-as-Live Substitution:** Live multi-container Docker compose tests are accurately classified as unexecuted in this environment. All transactional safety proofs and replica-set causal barrier verifications were executed against WiredTiger storage engines spawned via `MongoMemoryReplSet` (`count: 1`, replication protocol enabled, oplog enabled, majority read/write concern enabled).
