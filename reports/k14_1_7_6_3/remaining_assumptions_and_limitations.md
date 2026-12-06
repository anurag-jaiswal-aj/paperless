# Remaining Assumptions and Limitations

## Phase 2D.1K.14.1.7.6.3 — Deliverable 19

### 1. Executive Summary
This document provides complete operational transparency regarding residual assumptions, container environment constraints, and external operational prerequisites following the completion of Phase 2D.1K.14.1.7.6.3.

---

### 2. Container Tmpfs Dimensioning

#### Observation:
In `docker-compose.yml:110`, the application container mounts `/tmp` as:
```yaml
tmpfs:
  - /tmp:mode=1777,size=128M
```
While `uploadAdmissionGate` bounds concurrent Multer ingestion to at most $P = 50$ requests, the maximum allowable submission payload is:
$$10\text{ files} \times 5\text{ MB} = 50\text{ MB}$$
If 3 concurrent users upload 50 MB submissions simultaneously ($150\text{ MB}$ total), `/tmp` will exhaust its 128 MB capacity and Multer will throw `ENOSPC`.

#### Operational Requirement:
For production environments supporting peak concurrent 50 MB uploads, the deployment configuration should expand the tmpfs volume:
```yaml
tmpfs:
  - /tmp:mode=1777,size=2560M
```
or mount `/tmp` to a dedicated host disk volume with automated tmpfile reaping.

---

### 3. Upstream Reverse-Proxy Concurrency Boundaries

While `uploadAdmissionService` strictly bounds active S3 uploads to 50 and queued requests to 100 (rejecting beyond 150 with HTTP 429), an extreme network flood ($10,000\text{ syn-flood connections}$) would consume Node TCP socket handles.
In production deployments, an upstream reverse proxy or API gateway (e.g., Nginx, Cloudflare, AWS ALB) should enforce:
```nginx
limit_conn_zone $binary_remote_addr zone=addr:10m;
limit_conn addr 50;
client_max_body_size 50M;
```

---

### 4. Status of Finding F-04: Historical StorageJournal Retention

#### Operational Status:
**`BLOCKED BY EXTERNAL MIGRATION REQUIREMENT`**

- The administrative migration script `server/scripts/migrateHistoricalStorageJournalRetention.js` is fully authored, validated, and ready for execution.
- Under non-negotiable audit safety rules, live database migration scripts are prohibited from execution during automated development phases.
- New records created by current code unconditionally use `vacuumAt: null` and are 100% immune to TTL deletion.
- Production database administrators must schedule and execute the historical migration script during a designated operational maintenance window.
