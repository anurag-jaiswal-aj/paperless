# Phase 2D.1K.14.1.7.6.3.1 — Temporary Disk Capacity & Sizing Audit

## 1. Executive Summary

This report evaluates Critical Issue B: the relationship between the application's enforced upload admission limits, Multer's disk spooling configuration, and the host/container filesystem capacity.

The investigation reveals a critical configuration mismatch:
- **Maximum Admitted Disk Spooling Requirement**: $2.5\text{ GB}$ (50 active permits $\times$ 50 MB maximum request payload).
- **Deployed Container `/tmp` Capacity**: $128\text{ MB}$ (`tmpfs` mounted with `size=128M` in `docker-compose.yml:110`).

Because $128\text{ MB} \ll 2.5\text{ GB}$, the container's temporary filesystem will experience `ENOSPC` (No space left on device) during moderate concurrent load (as few as 3 concurrent maximum-size uploads). This is classified as an **OPEN DEPLOYMENT BLOCKER**.

---

## 2. Ingress Upload Limits Analysis

### 2.1 File and Request Boundaries
The Multer storage engine in `server/src/routes/responseRoutes.js` establishes explicit limits:

```javascript
// File: server/src/routes/responseRoutes.js:228-232
const upload = multer({
  storage: diskStorage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per individual file
  },
});

// File: server/src/routes/responseRoutes.js:231
const handleMultipartUpload = upload.array('files', 10); // Maximum 10 files per request
```

From these constraints, the mathematical bounds per request are:
- $\text{Max File Size} = 5\text{ MB} = 5,242,880\text{ bytes}$
- $\text{Max Files Per Request} = 10$
- $\text{Max Aggregate Request Payload} = 5\text{ MB} \times 10 = 50\text{ MB} = 52,428,800\text{ bytes}$

---

## 3. Worst-Case Temporary Disk Allocation

### 3.1 Concurrency Model
The upload admission controller (`server/src/services/uploadAdmissionService.js:33`) enforces an active concurrency cap:
$$\text{Active Upload Capacity } (P) = 50$$

Because `uploadAdmissionGate` precedes Multer (`responseRoutes.js:499-500`):
- At most $P = 50$ requests can be actively executing `handleMultipartUpload` and `submitResponse` simultaneously.
- The 100 queued requests ($Q = 100$) reside in memory waiting for a permit and have **zero** temporary disk footprint.

### 3.2 Maximum Theoretical Disk Consumption
In the worst-case scenario where all 50 admitted requests upload the maximum permitted payload (10 files of 5 MB each), the total disk space required on `/tmp` is:

$$\text{Disk}_{\text{worst-case}} = P \times \text{Max Request Payload} = 50 \times 50\text{ MB} = 2,500\text{ MB} \approx 2.44\text{ GiB}$$

Accounting for filesystem block allocation overhead (~4 KiB per file for 500 files $\approx 2\text{ MB}$):
$$\text{Total Required Temporary Disk Capacity} \ge 2.5\text{ GB}$$

---

## 4. Deployed Infrastructure Reality: The 128 MB Tmpfs

### 4.1 Configuration Audit
An audit of `docker-compose.yml` reveals the configuration for the Paperless backend container:

```yaml
# File: docker-compose.yml:108-111
services:
  server:
    ...
    tmpfs:
      - /tmp:size=128M,noexec,nosuid,nodev
```

### 4.2 Failure Mode Analysis
The configured `tmpfs` provides exactly $128\text{ MB}$ of RAM-backed temporary filesystem.

$$\text{Configured Capacity} = 128\text{ MB}$$
$$\text{Admitted Worst-Case Requirement} = 2,500\text{ MB}$$
$$\text{Deficit Ratio} = \frac{2500}{128} \approx 19.53\times$$

#### Concrete Saturation Scenarios:
1. **Scenario 1 (Worst-Case Payload)**:
   - Request 1: 10 files $\times$ 5 MB = 50 MB (Remaining: 78 MB).
   - Request 2: 10 files $\times$ 5 MB = 50 MB (Remaining: 28 MB).
   - Request 3: 10 files $\times$ 5 MB = 50 MB $\implies$ **Fails after 28 MB written**.
   - Result: Multer throws `Error: ENOSPC: no space left on device`.
2. **Scenario 2 (Average Payload: 2 files $\times$ 2.5 MB = 5 MB)**:
   - Saturated at $\lfloor 128 / 5 \rfloor = 25$ concurrent uploads.
   - Well below the admitted concurrency limit of 50.

---

## 5. Temporary File Lifecycle & Cleanup Robustness

### 5.1 Controller Cleanup
Temporary files are removed upon completion in `server/src/controllers/responseController.js:850-865`:

```javascript
// File: server/src/controllers/responseController.js:850-865
finally {
  // Guaranteed permit release
  if (localUploadPermit) {
    localUploadPermit.release();
  }
  // Guaranteed disk cleanup
  if (req.files && Array.isArray(req.files)) {
    for (const file of req.files) {
      if (file.path) {
        fs.unlink(file.path, (err) => {
          if (err && err.code !== 'ENOENT') {
            logger.warn(`Failed to cleanup temp file: ${file.path}`, err);
          }
        });
      }
    }
  }
}
```

### 5.2 Failure & Crash Residuals
- **Client Disconnect**: Handled by Multer / Express cleanup handlers.
- **Process Abrupt Crash (`SIGKILL` or OOM)**:
  - If `/tmp` is a `tmpfs`, all temporary files are in RAM and disappear upon container restart.
  - If `/tmp` is a persistent volume, an orphaned file sweep or container startup cleanup hook is required.

---

## 6. Required Remediation & Sizing Recommendations

The discrepancy between the admitted capacity (2.5 GB) and the deployed storage (128 MB) prevents unconditional production certification.

### Mandatory Configuration Adjustments:
1. **Option 1 (Expand tmpfs)**:
   Update `docker-compose.yml:110`:
   ```yaml
   tmpfs:
     - /tmp:size=3072M,noexec,nosuid,nodev
   ```
   *Requirement*: Host machine must have at least 4 GB free RAM dedicated to container tmpfs.

2. **Option 2 (Host Volume Mount)**:
   If host RAM is constrained, mount `/tmp` to host persistent NVMe storage:
   ```yaml
   volumes:
     - paperless-tmp:/tmp
   ```

3. **Option 3 (Dynamic Admission Scaling)**:
   If `/tmp` must remain 128 MB, active upload capacity $P$ must be programmatically capped:
   $$P_{\max} = \left\lfloor \frac{128\text{ MB} \times 0.8}{50\text{ MB}} \right\rfloor = 2$$
   Running with $P=2$ severely throttles throughput.

---

## 7. Conclusion

Critical Issue B is confirmed as an **OPEN DEPLOYMENT BLOCKER**. The application-level admission control code is mathematically sound ($50 \times 50\text{ MB} = 2.5\text{ GB}$), but the container environment is severely under-dimensioned ($128\text{ MB}$), causing predictable `ENOSPC` failures under legitimate concurrent load.
