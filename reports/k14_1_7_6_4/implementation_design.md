# Phase 2D.1K.14.1.7.6.4 — Implementation Design Note: Deployment Resource Sizing & Configuration Remediation

## 1. Executive Summary & Problem Formulation

The Phase 2D.1K.14.1.7.6.3.1 independent audit identified a critical resource-sizing contradiction in the production deployment topology:
- **Active Upload Admission Capacity ($P$)**: 50 concurrent requests.
- **Maximum Aggregate Request Payload ($T$)**: 50 MB (10 files $\times$ 5 MB).
- **Theoretical Active Temporary Storage Requirement**: $50 \times 50\text{ MB} = 2,500\text{ MB} \approx 2.44\text{ GiB}$.
- **Configured Container Scratch Space**: $128\text{ MB}$ (`tmpfs: - /tmp:mode=1777,size=128M` in `docker-compose.yml:110`).

As established by the audit, just 3 concurrent maximum-payload uploads ($150\text{ MB}$) exhaust the 128 MB tmpfs, causing fatal `ENOSPC: no space left on device` crashes.

Furthermore, specialist audits in Phase 2D.1K.14.1.7.6.4 revealed a vital Linux cgroup invariant: **`tmpfs` memory pages are backed by the Linux page cache (`shmem`) and are directly charged to the container cgroup memory limit (`memory.current`)**. Consequently, blindly expanding tmpfs to $3072\text{ MB}$ without increasing container memory would convert disk exhaustion into catastrophic kernel Out-Of-Memory (`SIGKILL 137`) termination.

This design establishes a mathematically consistent, safe, and robust resource policy reconciling active concurrency, temporary disk spooling, container cgroup boundaries, and Node.js V8 heap limits.

---

## 2. Comparative Evaluation of Architectural Approaches

### 2.1 Approach A — Strict Small Footprint (Retain 128 MB Tmpfs)
- **Mechanism**: Keep `size=128M` tmpfs untouched in `docker-compose.yml`. Throttle active upload admission to $P = 2$:
  $$D_{\text{required}} = 2 \times 50\text{ MB} = 100\text{ MB} \le 128\text{ MB} \quad (H = 28\text{ MB})$$
- **Pros**: Zero modification to container mounts or host RAM allocations.
- **Cons**: Severe throughput bottleneck. With $P = 2$, only two concurrent submissions can execute globally; any third upload is forced to wait in the queue, creating artificial latency spikes under modest traffic.

### 2.2 Approach B — Unconstrained High Concurrency (Expand Tmpfs to 3072 MB)
- **Mechanism**: Retain $P = 50$ and expand `/tmp` tmpfs to `size=3072M`.
- **Memory Footprint**: Under peak load, 50 uploads spooling 2500 MB into tmpfs consume 2500 MB of host RAM via the kernel page cache.
- **Container Memory Requirement**:
  $$M_{\text{required}} = M_{\text{baseline}} (110\text{ MB}) + M_{\text{streams}} (13\text{ MB}) + M_{\text{tmpfs}} (2500\text{ MB}) + M_{\text{headroom}} \approx 3,500\text{ MB}$$
- **Pros**: Maintains maximum theoretical concurrency of 50 simultaneous uploads.
- **Cons**: High operational risk. Requires minimum 4–8 GB host RAM dedicated to the server container alone. On small or medium VPS instances (1–4 GB RAM), this triggers host thrashing or container OOM.

### 2.3 Approach C — Hybrid Capacity Policy (Selected Architecture)
- **Mechanism**: Balance active concurrency to $P = 10$ and queue capacity to $Q = 50$. Expand `/tmp` tmpfs to $768\text{ MB}$ and set container memory limit to $1024\text{ MB}$ with $256\text{ MB}$ reservation and `--max-old-space-size=256`.
- **Mathematical Sizing**:
  - $D_{\text{required}} = P \times T = 10 \times 50\text{ MB} = 500\text{ MB}$.
  - Usable Tmpfs: $D = 768\text{ MB}$.
  - Disk Headroom: $H = 768\text{ MB} - 500\text{ MB} = 268\text{ MB}$ ($34.84\%$ safety reserve).
  - Peak Container Memory: $150\text{ MB (Process RSS)} + 500\text{ MB (Tmpfs)} + 15\text{ MB (kmem)} \le 665\text{ MB}$.
  - Memory Headroom: $1024\text{ MB} - 665\text{ MB} = 359\text{ MB}$ ($35.05\%$ memory reserve).
- **Pros**: Eliminates `ENOSPC`, eliminates container OOM, preserves high throughput (10 concurrent uploads processing up to 100–150 uploads/minute), and fits comfortably on standard host instances ($3+\text{ GB}$ host RAM).

---

## 3. Concrete Implementation Blueprint

### 3.1 Upload Admission Service Enhancements
In `server/src/services/uploadAdmissionService.js`:
1. **Explicit Parameter Bounds**:
   - `MIN_ACTIVE = 1`, `MAX_ACTIVE = 50`, `DEFAULT_ACTIVE = 10`.
   - `MIN_QUEUE = 0`, `MAX_QUEUE = 500`, `DEFAULT_QUEUE = 50`.
   - `MIN_TIMEOUT_MS = 1000`, `MAX_TIMEOUT_MS = 300000`, `DEFAULT_TIMEOUT_MS = 30000`.
2. **Defensive Clamping Helper (`parseBoundedInt`)**:
   - Rejects non-integers, NaN, and empty strings with fallback to safe default.
   - Enforces clamping to `[min, max]`, preventing silent unlimited configurations.

### 3.2 Ingress Client Disconnect Bridging in Express 4
In `server/src/routes/responseRoutes.js:430-465`:
1. `uploadAdmissionGate` instantiates an `AbortController`.
2. Listens to `req.on('close')` checking `if (!req.complete) abortController.abort(...)`.
3. Passes `signal: req.signal || abortController.signal` to `uploadAdmissionService.acquire()`.
4. Removes listener upon admission or failure, preventing memory leaks and avoiding false aborts of completed requests.

### 3.3 Production Docker Compose Sizing
In `docker-compose.yml:95-155`:
1. `tmpfs`: Update to `- /tmp:mode=1777,size=768M`.
2. `deploy.resources.limits.memory`: `1024M`.
3. `deploy.resources.reservations.memory`: `256M`.
4. `mem_limit`: `1024m`.
5. `environment`:
   - `UPLOAD_ADMISSION_MAX_CONCURRENT=10`
   - `UPLOAD_ADMISSION_MAX_QUEUE_SIZE=50`
   - `UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS=30000`
   - `NODE_OPTIONS=--max-old-space-size=256`

---

## 4. Invariant Preservation Guarantee

The implementation alters zero distributed storage schemas, zero transactional write protocols, and zero S3 upload stream pipelines. Single-read pass-through hashing via `HashingByteCounterTransform`, 16-slot OCC fencing, causal write barriers, 40-second ambiguity quarantines, and autonomous prefix sweeps remain 100% intact.
