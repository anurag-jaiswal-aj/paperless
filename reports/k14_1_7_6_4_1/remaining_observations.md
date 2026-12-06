# Phase 2D.1K.14.1.7.6.4.1 Audit Deliverable 21
# Remaining Observations & Operational Recommendations

## 1. Executive Summary

This deliverable catalogs the remaining observations identified across all specialist audits.
These observations do not block closure of Phase K.14.1.7.6.4 but are required operational improvements for production deployment and staging synchronization.

---

## 2. Remaining Observations Catalog

### Observation OBS-01: Staging Compose Profile Configuration Drift
- **Component**: `docker-compose.staging.yml`
- **Finding**: Staging omits the `tmpfs:` mount at `/tmp`, container memory limits (`mem_limit`, `deploy.resources`), and `NODE_OPTIONS=--max-old-space-size=256`.
- **Operational Impact**: Staging environments will not validate tmpfs boundaries or memory limits, masking potential cgroup OOM risks under burst testing.
- **Recommendation**: Mirror production resource configuration into `docker-compose.staging.yml` prior to staging deployment.

### Observation OBS-02: Host Physical RAM Prerequisite
- **Component**: Host Infrastructure Sizing
- **Finding**: While a single `server` container consumes at most $\sim 700\text{ MiB}$, the multi-container stack (MongoDB, MinIO, Nginx, Backup) under simultaneous burst can reach $2.88\text{ GiB} - 3.4\text{ GiB}$ peak demand.
- **Operational Impact**: On a 3.0 GB host without swap, simultaneous burst traffic and unconstrained MongoDB WiredTiger cache expansion could trigger host OOM killer.
- **Recommendation**: Provision at least 4.0 GB physical RAM for production hosts, or configure `--wiredTigerCacheSizeGB=0.5` in MongoDB and enable a 1–2 GB swapfile.

### Observation OBS-03: Environment Variable Concurrency Overrides
- **Component**: `server/src/services/uploadAdmissionService.js:124-133`
- **Finding**: `UPLOAD_ADMISSION_BOUNDS.MAX_ACTIVE` allows setting `UPLOAD_ADMISSION_MAX_CONCURRENT` up to 50.
- **Operational Impact**: If an operator increases concurrency to 50 without scaling tmpfs from 768M, peak demand could reach $2,500\text{ MB}$, leading to `ENOSPC` errors on `/tmp`.
- **Recommendation**: Document the proportional relationship in operations runbooks: $\text{tmpfs size} \ge P \times 50\text{ MiB} \times 1.5$.

### Observation OBS-04: Historical Journal Retention Migration (F-04)
- **Component**: `scripts/migrateHistoricalStorageJournalRetention.js`
- **Finding**: Migration script remains strictly unexecuted.
- **Status**: **STRICTLY BLOCKED BY EXTERNAL MIGRATION REQUIREMENT**. Production execution requires explicit scheduling during an authorized maintenance window with physical database snapshots.
