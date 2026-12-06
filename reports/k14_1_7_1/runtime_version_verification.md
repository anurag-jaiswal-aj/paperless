# Deliverable 2: `runtime_version_verification.md`
# Phase 2D.1K.14.1.7.1 — Independent Runtime & Environment Verification

**Document ID:** `runtime_version_verification.md`  
**Phase:** 2D.1K.14.1.7.1 (Independent Implementation Closure & Recovery Safety Audit)  
**Audit Timestamp:** 2026-11-25T09:43:54+05:30  
**Status:** `VERSION-VERIFIED`  

---

## 1. Verified Runtime Versions

| Component | Claimed in K.14.1.7 Report | Independently Observed Value | Verification Method | Evidence Classification |
|---|---|---|---|---|
| **Node.js Runtime** | `v20.x` (Node 20 LTS) | **`v24.10.0`** | `node -v` | `VERSION-VERIFIED` (**Discrepancy noted**) |
| **MongoDB Node.js Driver** | `mongodb@6.20.0` | **`6.20.0`** | `require('./server/node_modules/mongodb/package.json').version` | `VERSION-VERIFIED` |
| **Mongoose ODM** | `mongoose@^8.24.10` | **`8.24.10`** | `require('./server/node_modules/mongoose/package.json').version` | `VERSION-VERIFIED` |
| **Vitest Test Runner** | `vitest@5.0.3` | **`5.0.3`** | `require('./node_modules/vitest/package.json').version` | `VERSION-VERIFIED` |
| **mongodb-memory-server** | `mongodb-memory-server` | **`11.3.0`** | `require('./server/node_modules/mongodb-memory-server/package.json').version` | `VERSION-VERIFIED` |
| **Docker Compose MongoDB Image** | `mongo:7.0` | **`mongo:7.0`** (configured tag) | `docker-compose.yml:3` | `SOURCE-VERIFIED` (Config only) |
| **Live Docker Daemon / `mongod` Container** | Running `mongo:7.0` `rs0` | **Docker daemon not running** (`connect: no such file or directory` at `/Users/anurag/.docker/run/docker.sock`) | `docker ps` | `UNVERIFIED` (No live Docker `mongod` or MinIO container running during audit) |

---

## 2. Replica Set & Transaction Configuration

### A. `docker-compose.yml` Configuration (`SOURCE-VERIFIED`)
- **Lines 2–4:** `mongo` service uses `image: mongo:7.0` with command:
  `["mongod", "--replSet", "rs0", "--bind_ip_all", "--setParameter", "transactionLifetimeLimitSeconds=15"]`
- **Lines 19–39:** Healthcheck initializes single-member replica set `rs0` (`_id: 'rs0', members: [{ _id: 0, host: 'mongo:27017' }]`).
- **Lines 45–60:** `minio` service uses `image: cgr.dev/chainguard/minio:latest` (`server /data --console-address :9001`).

### B. Test Replica Set Configuration (`SOURCE-VERIFIED`)
- `server/src/testUtils/replSetHelper.js:30-33`:
  ```js
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' }
  });
  ```
- Uses a **single-node** WiredTiger replica set (`count: 1`) in `mongodb-memory-server@11.3.0`.
- **Audit Implication:** Single-node `MongoMemoryReplSet` (`count: 1`) validates WiredTiger multi-document ACID transactions and write conflicts, **but cannot empirically test multi-node replication lag, real `wtimeout` across secondaries, or real primary-stepdown elections**. Furthermore, MinIO is not running; storage calls in tests are mocked/spied.
