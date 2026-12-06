# Phase 2D.1K.14.1.7.6.4 — Remaining Assumptions and Operational Limitations

## 1. Executive Summary

This report catalogues all remaining architectural assumptions, deployment prerequisites, and deferred requirements following the completion of Phase 2D.1K.14.1.7.6.4.

---

## 2. Catalog of Operational Limitations & Assumptions

### 2.1 Host Physical RAM Sizing (Deployment Prerequisite)
- **Observation**: While container limits are strictly bounded at $1024\text{ MB}$ for the server container, the host machine hosting the full Paperless stack (Server + Mongo + MinIO + Backup) requires a minimum of **$3.0\text{ GB}$ physical host RAM** to operate without swap thrashing.
- **Status**: Documented as an infrastructure deployment prerequisite.

### 2.2 Volatile Tmpfs Dependency
- **Observation**: The automatic vaporization of crash leftovers depends on `/tmp` remaining an in-memory `tmpfs`. If an operator switches `/tmp` to a persistent disk volume, a container boot-time stale file cleaner must be introduced.
- **Status**: Architectural requirement documented in runbooks.

### 2.3 Historical F-04 StorageJournal Retention Migration
- **Status**: `BLOCKED BY EXTERNAL MIGRATION REQUIREMENT`
- **Detail**: Historical StorageJournal documents containing `vacuumAt: Date` values remain subject to the legacy TTL index `idx_storage_journal_ttl_vacuum`. The migration script `scripts/migrateHistoricalStorageJournalRetention.js` remains strictly unexecuted until an authorized maintenance window.

### 2.4 Single-Active-Mutating-Node ($N = 1$) Throughput Ceiling
- **Status**: Architectural invariant.
- **Detail**: Enforced by MongoDB singleton leader lease. Deployment-wide upload throughput is capped at $P = 10$ concurrent streams (processing ~100–150 uploads/minute).
