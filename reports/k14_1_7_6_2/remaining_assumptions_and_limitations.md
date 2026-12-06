# Remaining Assumptions and Limitations

## Executive Summary

Phase 2D.1K.14.1.7.6.2 completed an exhaustive, rigorous closure audit of upload concurrency and late-operation safety in Paperless. To ensure complete operational transparency, this document articulates the residual assumptions, environmental dependencies, and operational boundaries of the audited system.

---

## 1. Ingestion Memory Boundaries and Multer Disk Spooling

### 1.1 Ingestion Mechanism
When client HTTP multipart requests arrive at Paperless:
1. Multer processes the incoming multipart stream and spools files to temporary local disk storage (`os.tmpdir()` or configured upload dir).
2. Only after Multer finishes writing the file to disk does `responseController.submitResponse` execute.
3. `StorageService.uploadFile` then streams the file from disk through `HashingByteCounterTransform` directly to S3.

### 1.2 Boundary Implications
- **Disk Space Dependency**: The maximum submission size and volume are bounded by the host's temporary disk volume, not Node process RAM.
- **Node Process RAM**: Memory consumed during S3 streaming is strictly bounded ($\approx 256\text{ KiB}$ per stream). Node memory does not grow with file size.

---

## 2. Upstream Concurrency Throttling

### 2.1 The Connection Pool Model
- `@smithy/node-http-handler` enforces `maxSockets = 50`.
- File uploads within a submission request are strictly sequential ($N_{\text{req}} = 1$).
- Active on-the-wire S3 streams are capped at 50, consuming at most $12.8\text{ MiB}$ of stream buffer memory.

### 2.2 Unbounded Request Queueing Under Extreme Load
- If the application receives $R > 50$ concurrent submission requests, requests beyond 50 wait in Node's HTTP agent queue (`agent.requests`).
- Each queued request holds an open file stream with paused stream buffers ($\approx 216\text{ KiB}$) and 1 open file descriptor.
- **Operational Requirement**: In high-traffic production environments, an upstream reverse proxy (e.g. Nginx, Cloudflare, AWS ALB) should enforce connection or request rate limits (e.g., capping concurrent `/api/responses` requests to $\le 50$) to avoid unbounded file descriptor accumulation during traffic spikes.

---

## 3. Finding F-04: External Migration Prerequisite

### 3.1 Historical StorageJournal Retention
As documented in Deliverable 16, current code assigns `vacuumAt: null` to nonterminal records, preventing automated TTL deletion.
However, historical documents created prior to Phase K.14.1.7.2 may retain legacy expiring timestamps.

### 3.2 Status
- The administrative remediation script `server/scripts/migrateHistoricalStorageJournalRetention.js` is fully authored and tested.
- It remains **unexecuted** in accordance with read-only audit rules.
- **Operational Requirement**: Database administrators must schedule and execute this migration script prior to general production release to ensure historical records are permanently protected.

---

## 4. Single-Instance Mutating Deployment Assumption

### 4.1 Mutating Worker Singleton
Background reconciliation and prefix sweeping rely on `instanceLeaseService.js`, which enforces a singleton worker lease (`INSTANCE_LEASE_SINGLETON_ID`).
- Only **one** Node instance may act as the active reconciliation/sweep worker at any time.
- If multiple worker instances are deployed in a cluster, they operate in active-passive standby mode, competing for the singleton lease.
- Concurrency does not multiply across nodes for background storage mutations.

---

## 5. Summary Matrix of Operational Assumptions

| Domain | Assumption / Dependency | Mitigation / Verification |
|---|---|---|
| Ingestion Storage | Temporary disk volume has sufficient capacity for in-flight uploads | Multer disk spooling isolates Node process heap |
| Network Concurrency | Reverse proxy caps incoming concurrent submission requests | Active S3 sockets capped at 50; memory $\le 12.8\text{ MiB}$ |
| Background Workers | Single active mutating worker via MongoDB lease | Monotonic CAS epoch and 2000ms headroom prevent split-brain |
| Historical Data | DB admin executes `migrateHistoricalStorageJournalRetention.js` | Script validated; F-04 blocked on external execution |

---

## 6. Conclusion
The operational assumptions and boundaries identified are standard for production distributed systems. When deployed behind standard reverse-proxy rate limiting, the Paperless storage architecture provides robust, provable memory boundedness and distributed safety.
