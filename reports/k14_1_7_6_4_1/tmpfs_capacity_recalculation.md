# Phase 2D.1K.14.1.7.6.4.1 Audit Deliverable 07
# Tmpfs Capacity Recalculation & Headroom Verification

## 1. Executive Summary

This deliverable provides an independent mathematical verification and cgroup accounting audit of the RAM-backed temporary filesystem (`tmpfs`) mounted at `/tmp` in the `server` container.

Phase K.14.1.7.6.4 established:
- Default active upload concurrency: $P = 10$
- Maximum files per submission request: $F = 10$
- Maximum file size per uploaded file: $S = 5\text{ MiB} = 5,242,880\text{ bytes}$
- Docker `tmpfs` mount size: `768M`

---

## 2. Mathematical Proof of Worst-Case Temporary Storage Demand

### 2.1 Single Submission Request Maximum ($T$)
The maximum file payload spooled by Multer to `/tmp` for any single admitted submission request is:
$$T = F \times S$$
$$T = 10 \times 5,242,880\text{ bytes} = 52,428,800\text{ bytes}$$
- In binary units: $T = 50.00\text{ MiB}$
- In decimal units: $T = 52.43\text{ MB}$

### 2.2 Aggregate Admitted Concurrency Maximum ($D_{\text{required}}$)
With upload admission gating actively enforcing at most $P = 10$ concurrent upload operations:
$$D_{\text{required}} = P \times T$$
$$D_{\text{required}} = 10 \times 52,428,800\text{ bytes} = 524,288,000\text{ bytes}$$
- In binary units: $D_{\text{required}} = 500.00\text{ MiB}$
- In decimal units: $D_{\text{required}} = 524.29\text{ MB}$

### 2.3 Configured Tmpfs Size ($D_{\text{configured}}$)
The Docker Compose file specifies `size=768M`.
In the Linux kernel `tmpfs` implementation, `size=768M` is parsed by `mm/shmem.c` as binary mebibytes ($768 \times 1024 \times 1024\text{ bytes}$):
$$D_{\text{configured}} = 768\text{ MiB} = 805,306,368\text{ bytes}$$
- In binary units: $D_{\text{configured}} = 768.00\text{ MiB}$
- In decimal units: $D_{\text{configured}} = 805.31\text{ MB}$

### 2.4 Headroom Calculation
$$H = D_{\text{configured}} - D_{\text{required}}$$
- In binary units:
  $$H_{\text{binary}} = 768\text{ MiB} - 500\text{ MiB} = 268.00\text{ MiB}$$
  $$\text{Safety Margin} = \frac{268\text{ MiB}}{768\text{ MiB}} \times 100\% = 34.90\%$$
- In decimal units:
  $$H_{\text{decimal}} = 805.31\text{ MB} - 524.29\text{ MB} = 281.02\text{ MB}$$
  $$\text{Safety Margin} = \frac{281.02\text{ MB}}{805.31\text{ MB}} \times 100\% = 34.90\%$$

The claimed **268 MB** headroom in the implementation report is verified to be $268\text{ MiB}$ ($281.02\text{ MB}$ decimal), providing an exact **34.90% safety margin** under full simultaneous saturation of all 10 admission slots with maximum-sized files.

---

## 3. Storage Users and Exclusivity Audit

An exhaustive grep across the codebase confirmed that:
1. **Multer Disk Spooling**: Configured in `server/src/routes/responseRoutes.js:288` with `dest: os.tmpdir()`.
2. **Zero Secondary Disk Spooling**: Downloads and exports stream directly from S3 or MongoDB using pass-through streaming; they do not buffer to `/tmp`.
3. **Recovery Verifier & Tests**: Only test files (`recoveryVerifier.test.js`, `docxValidator.test.js`) create temporary files in `os.tmpdir()`. In production container execution, test files are never invoked.
4. **Exclusivity**: Multer is the **sole application writer** to `/tmp`.

---

## 4. Tmpfs Volatility and Crash Vaporization

In the event of an ungraceful container crash (e.g., OOM kill, SIGKILL, host power loss):
- `tmpfs` is completely backed by kernel memory (`shmem`).
- Container death causes the kernel to release all allocated `shmem` pages immediately.
- Upon container restart, the `/tmp` mount is remounted completely clean.
- This guarantees **zero disk leakage across container restarts**, a significant operational reliability improvement over persistent volume bind-mounts.
