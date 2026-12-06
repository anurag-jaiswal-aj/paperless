# Deliverable 18: `remaining_assumptions_and_limitations.md`
# Disclosed Assumptions, Environment Boundaries & Runtime Limitations

**Phase:** Phase 2D.1K.14.1.7.3 (Independent Implementation Closure & Production Safety Audit)  
**Audit Timestamp:** 2026-11-25T10:37:00+05:30  
**Auditor:** Principal Lead Auditor  

---

## 1. Disclosed Runtime & Infrastructure Boundaries

1. **Docker Daemon & Live Containers:**
   - The local Docker daemon was active during audit inspection, but Paperless production containers (`mongo:7.0`, `minio/minio`) defined in `docker-compose.yml` were **not running**.
   - Automated test execution was conducted against in-memory replica sets (`mongodb-memory-server@11.3.0` / `MongoMemoryReplSet`) with WiredTiger storage engine.
   - **Audit Disclosure:** While `MongoMemoryReplSet` accurately emulates WiredTiger multi-document transactions, write conflicts, majority write concern, and causal sessions, it executes on a single process. Multi-node network partition dynamics, replication lag across physical network switches, and real cross-region S3 replication were not physically exercised.

2. **Storage Provider Emulation in Automated Tests:**
   - Tests run against memory or mock S3 provider adapters (`s3Provider.js`).
   - Physical AWS S3 / MinIO high-availability clusters were not provisioned, maintaining strict compliance with PROH-01 (zero physical backups or paid cloud infrastructure).

3. **Node.js Environment:**
   - Active host environment runs Node.js `v24.10.0`.
   - Production Docker images target Node.js `20-alpine`.
   - All ES2022 syntax, `crypto.randomUUID()`, and MongoDB Driver 6.x features were verified compatible across both versions.

---

## 2. Operational Database Migration Requirement for Existing Deployments

1. **New Deployments vs Existing Databases:**
   - In fresh deployments, all response attachments committed via `commitInTransaction` receive `vacuumAt: null` from inception, ensuring permanent retention.
   - In existing production databases that ran under K.14.1.7 or earlier, historical `COMMITTED` records already have a `vacuumAt: Date` value populated.
   - **Critical Disclosure:** Changing application code does NOT retroactively update existing documents in MongoDB.
   - Before deploying K.14.1.7.2/K.14.1.7.3 to a running database with pre-existing data, operators **must** execute an operational MongoDB update:
     ```javascript
     db.storage_operations.updateMany(
       { status: 'COMMITTED', vacuumAt: { $ne: null } },
       { $set: { vacuumAt: null } }
     );
     ```
     Failure to execute this migration will result in MongoDB `TTLMonitor` deleting historical pre-K.14.1.7.2 records when their 7-day timestamp elapses.

---

## 3. Keyring Security Boundary

1. **Public Keyring Mounting:**
   - Detached Ed25519 signature verification in `recoveryVerifier.js` relies on a host public keyring mounted at `/etc/paperless/keys/manifest_keys.json`.
   - The security boundary requires that the host volume be mounted read-only (`:ro`) and restricted to `root` file permissions (`0400`) to prevent unprivileged containers or attackers from substituting the verification key.
