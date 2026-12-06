# Phase 2D.1K.14.1.7.6.3.1 — Remaining Assumptions & Operational Limitations

## 1. Executive Summary

This report catalogues all remaining architectural assumptions, external operational dependencies, and unresolved blockers identified during the independent admission control closure audit.

---

## 2. Inventory of Remaining Limitations

### 2.1 Blocker 1: Container `/tmp` Tmpfs Sizing (Open Deployment Blocker)
- **Status**: **BLOCKER**
- **Detail**: `docker-compose.yml:110` mounts `/tmp` as a `128M` tmpfs. Worst-case admitted load ($50 \times 50\text{ MB}$) requires $2.5\text{ GB}$. Saturated uploads will trigger `ENOSPC`.
- **Required Action**: Expand `/tmp` tmpfs to $\ge 2.5\text{ GB}$ (e.g. `size=3072M`) or bind mount to a dedicated host storage volume before production deployment.

### 2.2 Limitation 2: Express 4 Client Abort Latency
- **Status**: **ACCEPTABLE WITH REMEDIATION RECOMMENDED**
- **Detail**: In Express 4, `req.signal` is `undefined`. Client disconnects while queued are not aborted instantly via `AbortSignal`, but are reclaimed deterministically when the 30-second queue timeout expires.
- **Required Action**: Wire `req.on('close')` to create an `AbortController` in `uploadAdmissionGate`.

### 2.3 Blocker 3: Historical StorageJournal TTL Migration (F-04)
- **Status**: **BLOCKED BY EXTERNAL MIGRATION REQUIREMENT**
- **Detail**: Historical StorageJournal records may contain `vacuumAt: Date` values subject to the legacy TTL index (`idx_storage_journal_ttl_vacuum` with `expireAfterSeconds: 0`). The remediation migration script `scripts/migrateHistoricalStorageJournalRetention.js` remains strictly unexecuted.
- **Required Action**: Execute migration in a dedicated, authorized operational maintenance window.

### 2.4 Limitation 4: Single-Active Mutating Node ($N = 1$) Scalability Bound
- **Status**: **ARCHITECTURAL BOUND**
- **Detail**: Horizontal scaling is constrained by the singleton leader lease. All mutating HTTP requests must be handled by the single leader instance. Total application upload throughput is capped at 50 concurrent streams ($~125\text{ MB/s}$ on Gigabit networking).

### 2.5 Dependency 5: Reverse Proxy Upstream Protections
- **Status**: **DEPLOYMENT PREREQUISITE**
- **Detail**: The application-level admission control queue ($Q = 100$) protects Node.js memory. However, to prevent TCP socket exhaustion under DDoS, an upstream reverse proxy (e.g., NGINX, Cloudflare) must enforce IP connection rate-limiting and connection caps.

---

## 3. Risk Assessment Matrix

| Limitation / Blocker | Severity | Likelihood Under Peak Load | Mitigation Status |
| :--- | :--- | :--- | :--- |
| 128 MB Tmpfs `ENOSPC` | **HIGH** | High ($\ge 3$ large uploads) | Requires docker-compose edit |
| Express 4 Abort Delay | **LOW** | Medium (client churn) | 30s timeout bounds memory |
| Historical Journal TTL | **MEDIUM** | Continuous | Awaiting external maintenance |
| $N=1$ Horizontal Limit | **LOW** | Low (sufficient for design target) | Documented architecture |
| Upstream Proxy Dependency | **MEDIUM** | Low (internal/protected) | Standard infra deployment |
