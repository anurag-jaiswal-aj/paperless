# Phase 2D.1K.14.1.7.6.4.1 Audit Deliverable 10
# Host Memory Prerequisites & Multi-Container Stack Sizing

## 1. Executive Summary

This deliverable analyzes host system capacity prerequisites for running the full Paperless multi-container Docker Compose stack.
It compares the 3.0 GB host RAM prerequisite derived in Phase K.14.1.7.6.4 against the multi-container stack requirements and provides an authoritative capacity recommendation.

---

## 2. Multi-Container Stack Memory Sizing Matrix

The Paperless production deployment consists of five containers defined in `docker-compose.yml`:

| Service / Container | Memory Limit (`mem_limit`) | Typical Working Set (Idle/Low) | Peak Burst Working Set | Memory Determinism |
|---|---|---|---|---|
| **`server`** | `1024M` (enforced) | $120\text{ MiB}$ | $700\text{ MiB}$ (with 500M tmpfs) | Deterministic (bounded by $P=10$ and limits) |
| **`mongodb`** | **Unspecified** (unlimited) | $250\text{ MiB}$ | $512\text{ MiB} - 1024\text{ MiB}$ | WiredTiger cache defaults to $50\%$ of (Host RAM $- 1\text{GB}$) |
| **`s3` (MinIO)** | **Unspecified** (unlimited) | $150\text{ MiB}$ | $256\text{ MiB} - 512\text{ MiB}$ | Go runtime memory pools under high concurrent I/O |
| **`backup`** | `512M` (enforced) | $20\text{ MiB}$ (sleeping) | $150\text{ MiB} - 350\text{ MiB}$ | Bounded during periodic mongodump/archive |
| **`client` (Nginx)** | **Unspecified** (unlimited) | $15\text{ MiB}$ | $30\text{ MiB} - 50\text{ MiB}$ | Deterministic (static assets & proxy buffers) |
| **Host OS + Docker Daemon** | N/A | $500\text{ MiB}$ | $800\text{ MiB} - 1024\text{ MiB}$ | Kernel, containerd, logging, system services |

---

## 3. Host Memory Capacity Analysis

### 3.1 Steady-State Working Set
Under moderate operational load:
$$\text{Demand}_{\text{steady}} = 120 + 250 + 150 + 20 + 15 + 500 = 1,055\text{ MiB} \approx 1.05\text{ GiB}$$
A host with **3.0 GB physical RAM** comfortably accommodates steady-state operations with approximately $1.95\text{ GB}$ free page cache.

### 3.2 Peak Worst-Case Burst Demand
Under simultaneous peak burst (10 concurrent 50 MB uploads to `server`, heavy query execution in `mongodb`, high multipart I/O in `s3`, and active background `backup`):
$$\text{Demand}_{\text{peak}} = 700 + 768 + 384 + 256 + 40 + 800 = 2,948\text{ MiB} \approx 2.88\text{ GiB}$$
- On a **3.0 GB host**, total demand ($2.88\text{ GiB}$) approaches the physical ceiling ($96\%$).
- If MongoDB or MinIO expands beyond estimated working sets due to missing container memory limits, the host kernel may invoke the host OOM killer.

---

## 4. Auditor Conclusion and Recommendation

1. **3.0 GB Physical RAM**: Represents the **absolute minimum operating threshold**. At 3.0 GB, production stability requires either:
   - Configuring explicit WiredTiger cache sizing (`--wiredTigerCacheSizeGB=0.5`) in the `mongodb` service definition.
   - Enabling a 1.0–2.0 GiB swapfile on the host as an emergency buffer.
2. **4.0 GB Physical RAM**: Represents the **recommended unconditioned minimum** for production deployment. A 4.0 GB host provides a robust $\sim 1.1\text{ GiB}$ ($27.5\%$) safety buffer above peak multi-container burst demand.
