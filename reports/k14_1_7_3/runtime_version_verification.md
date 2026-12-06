# Deliverable 2: `runtime_version_verification.md`
# Phase 2D.1K.14.1.7.3 — Runtime, Driver & Dependency Version Verification

**Phase:** Phase 2D.1K.14.1.7.3 (Independent Implementation Closure & Production Safety Audit)  
**Audit Timestamp:** 2026-11-25T10:33:00+05:30  

---

## 1. Runtime Environment Versions

Execution environment versions verified via Node.js runtime inspection:

| Component | Active Host Version | Repository / Production Config | Compatibility Assessment |
|---|---|---|---|
| **Node.js** | `v24.10.0` | `20-alpine` (`server/Dockerfile`) | Active host runs Node 24.10.0. All ES2022 features, native `crypto.randomUUID()`, and AsyncLocalStorage work identically in Node 20 and Node 24. |
| **npm** | `11.6.0` | `10.x` | Standard package manager. |
| **MongoDB Driver** | `6.20.0` | `mongodb@^6.20.0` (via Mongoose) | Supports Client-Side Operation Timeout (`timeoutMS`), `MongoOperationTimeoutError`, Causal Consistency, and Transactions. |
| **Mongoose** | `8.24.10` | `mongoose@^8.24.10` | Supports MongoDB Driver 6.x sessions, transactional options, and majority concerns. |
| **Vitest** | `5.0.3` | Installed in root `node_modules` | Standard test runner executing unit and integration suites. |
| **mongodb-memory-server** | `11.3.0` | Installed in `server/node_modules` | Spins up single-node replica set (`MongoMemoryReplSet`) with WiredTiger storage engine. |

---

## 2. Docker & Infrastructure Topology

- **Docker Daemon:** Running on host (`aeroiq-db` postgis container active).
- **Paperless Containers (`docker-compose.yml`):**
  - `mongo`: `mongo:7.0` configured with `--replSet rs0 --setParameter transactionLifetimeLimitSeconds=15`. **Status: NOT RUNNING.**
  - `minio`: `minio/minio:RELEASE.2024-05-10T01-41-38Z`. **Status: NOT RUNNING.**
- **Test Infrastructure Distinction:**
  - All automated test suites run using `mongodb-memory-server@11.3.0` (`MongoMemoryReplSet`).
  - Storage operations in tests are mediated through memory or mock providers.
  - **Explicit Audit Disclosure:** No live multi-node MongoDB replica set or multi-instance MinIO cluster was active during test execution. Tests verify the logical algorithms, WiredTiger write-concurrency, and driver behaviors, but do not assert multi-datacenter network partition timing.
