# Phase 2D.1K.14.1.7.6.4.1 Audit Deliverable 06
# Compose Profile Matrix & Staging Divergence Analysis

## 1. Executive Summary

This deliverable analyzes the Docker Compose configuration files across profiles in the Paperless repository:
- Production configuration: `docker-compose.yml`
- Staging configuration: `docker-compose.staging.yml`

The objective is to verify whether the deployment resource limits implemented in Phase K.14.1.7.6.4 are consistently defined, identify any configuration drift or staging divergence, and evaluate the operational risks associated with profile differences.

---

## 2. Configuration Matrix Across Environments

| Setting | Production (`docker-compose.yml`) | Staging (`docker-compose.staging.yml`) | Divergence Assessment |
|---|---|---|---|
| **`/tmp` Mount Type** | `tmpfs` | Host bind mount / overlayfs (omitted) | **HIGH DIVERGENCE**: Staging writes temporary files to root container overlayfs instead of RAM-backed tmpfs. |
| **`/tmp` Mount Size** | `size=768M` (mode=1777) | Unspecified (bounded only by host disk) | Staging does not validate tmpfs capacity boundaries. |
| **Container Memory Limit** | `1024M` (`mem_limit` & `limits.memory`) | Unspecified (unlimited) | Staging container can expand memory indefinitely, masking cgroup OOM risks. |
| **Memory Reservation** | `256M` (`mem_reservation` & `reservations.memory`) | Unspecified (unlimited) | Staging does not enforce memory reservation. |
| **Node.js Old Space** | `NODE_OPTIONS=--max-old-space-size=256` | Unspecified (V8 default ~1.4GB) | Staging Node.js heap can exceed production ceiling, masking leaks. |
| **Active Concurrency** | Default `10` (`UPLOAD_ADMISSION_BOUNDS`) | Default `10` | Aligned in application code. |
| **Queue Concurrency** | Default `50` (`UPLOAD_ADMISSION_BOUNDS`) | Default `50` | Aligned in application code. |
| **Admission Timeout** | Default `30000ms` | Default `30000ms` | Aligned in application code. |
| **Nginx `client_max_body_size`** | `60M` (`client/nginx.conf`) | `60M` (`client/nginx.conf`) | Aligned across ingress. |

---

## 3. Detailed Audit of Profile Files

### 3.1 Production Profile (`docker-compose.yml`)
Lines 114–128 of `docker-compose.yml` demonstrate full compliance with the Phase K.14.1.7.6.4 resource specification:
```yaml
    tmpfs:
      - /tmp:mode=1777,size=768M
    environment:
      - NODE_OPTIONS=--max-old-space-size=256
    deploy:
      resources:
        limits:
          memory: 1024M
        reservations:
          memory: 256M
    mem_limit: 1024M
    mem_reservation: 256M
```
- Dual syntax (`deploy.resources` for Swarm/Compose v2 and top-level `mem_limit`/`mem_reservation` for Compose v1/legacy engines) ensures that memory limits are enforced regardless of Docker engine invocation style.
- `tmpfs` is explicitly configured with `size=768M` and Unix sticky permissions `mode=1777`.

### 3.2 Staging Profile (`docker-compose.staging.yml`)
Inspection of `docker-compose.staging.yml` reveals that the `server` service definition:
1. **Lacks the `tmpfs:` configuration block.** Temporary files spooled by Multer to `/tmp` in staging reside on the container's writable overlay filesystem or backing volume.
2. **Lacks container memory limits.** Neither `deploy.resources.limits.memory` nor `mem_limit` is declared.
3. **Lacks `NODE_OPTIONS=--max-old-space-size=256`.** V8 in staging runs with the default heap limit based on host physical RAM (often 1.4 GiB to 2 GiB on 4–8 GB hosts).

---

## 4. Operational Risk Analysis of Staging Divergence

1. **False Sense of Security**: Staging will not detect OOM kill conditions or tmpfs capacity exhaustion. A burst of requests that might threaten container limits in production will succeed in staging because memory is unconstrained.
2. **Disk I/O vs RAM Performance Drift**: In production, writing 500 MB of temporary files to `tmpfs` is an in-memory memory copy operation ($>1\text{ GB/s}$). In staging, writing to overlayfs incurs physical disk or SSD I/O, leading to different timing characteristics and potential latency discrepancies.
3. **Storage Accumulation on Ungraceful Crash**: In production, container restarts vaporize `/tmp` entirely because tmpfs is volatile memory. In staging, an ungraceful container crash may leave orphaned temporary files on the overlay filesystem until the container is recreated (`docker compose down -v`).

---

## 5. Auditor Recommendations

> [!NOTE]
> In accordance with the **Strict Read-Only Mandate**, no changes were made to `docker-compose.staging.yml` during this audit.

The following non-blocking observation and runbook recommendation are registered:
1. **Align Staging Configuration**: Update `docker-compose.staging.yml` prior to staging deployment to include:
   ```yaml
       tmpfs:
         - /tmp:mode=1777,size=768M
       environment:
         - NODE_OPTIONS=--max-old-space-size=256
       deploy:
         resources:
           limits:
             memory: 1024M
           reservations:
             memory: 256M
       mem_limit: 1024M
       mem_reservation: 256M
   ```
2. **CI Profile Validation**: Add a linter or test check ensuring that resource limit stanzas match across production and staging Compose files.
