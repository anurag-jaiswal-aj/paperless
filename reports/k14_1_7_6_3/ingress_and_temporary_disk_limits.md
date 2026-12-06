# Ingress and Temporary Disk Limits

## Phase 2D.1K.14.1.7.6.3 — Deliverable 11

### 1. Executive Summary
Multer disk storage (`multer.diskStorage`) spools incoming multipart HTTP payloads to `os.tmpdir()` before Express middleware passes control to application controllers.
Without ingress-level admission control, concurrent client uploads could exhaust the temporary disk volume.
This document analyzes the disk resource bounds enforced by `uploadAdmissionGate` and evaluates the container tmpfs limits.

---

### 2. The Ingress Defense Mechanism

By placing `uploadAdmissionGate` **before** `handleMultipartUpload` in `responseRoutes.js:425`:

```javascript
router.post(
  '/:formId',
  validateObjectId('formId'),
  submissionLimiter,
  preValidateSubmissionForm,
  uploadAdmissionGate,      // <--- GATED HERE!
  handleMultipartUpload,    // <--- Only admitted requests touch disk!
  withMutationScope(submitResponse)
);
```

#### Verification:
1. **Queued Waiters ($Q \le 100$)**:
   - Requests waiting in the admission queue have **not** yet been consumed by Multer.
   - The incoming network stream remains buffered in Node's kernel/socket buffer.
   - **Zero temporary files are created on disk by queued waiters**.
2. **Rejected Excess Arrivals ($R > 150$)**:
   - Immediately rejected with HTTP 429 *before* reading the multipart body.
   - **Zero disk bytes allocated**.
3. **Admitted Concurrent Ingress ($P \le 50$)**:
   - At most 50 concurrent requests can execute Multer disk spooling simultaneously.

---

### 3. Quantitative Disk Budget Evaluation

| Parameter | Configuration / Origin | Worst-Case Bound |
|---|---|---|
| Max Files Per Submission | `MAX_UPLOAD_FILES` (`responseRoutes.js:223`) | 10 files |
| Max File Size | `MAX_FILE_SIZE` (`responseRoutes.js:221`) | 5 MB (5,242,880 bytes) |
| Max Payload Per Request | $10 \times 5\text{ MB}$ | 50 MB |
| Concurrent Multipart Parsers | Bounded by active admission capacity $P$ | $\le 50$ requests |
| **Theoretical Max Disk Usage** | $50 \times 50\text{ MB}$ | **2.5 GB** |

---

### 4. Container Tmpfs Limitation and Production Deployment Recommendation

In `docker-compose.yml:110`, the container is configured with:
```yaml
tmpfs:
  - /tmp:mode=1777,size=128M
```
- **The Constraint**: A tmpfs size of 128 MB can support up to:
  $$\frac{128\text{ MB}}{50\text{ MB}} \approx 2.5\text{ concurrent max-size submissions}$$
  If 3 concurrent users simultaneously upload the maximum 50 MB payload, `/tmp` will experience `ENOSPC`.
- **Production Recommendation**:
  1. For production container deployments utilizing `tmpfs` for `/tmp`, the tmpfs size must be configured to at least **2.5 GB** (`size=2560M`), or mounted to host persistent disk storage with automatic cleanup.
  2. In high-traffic environments, upstream reverse proxies (e.g., Nginx) should enforce a `client_max_body_size 50M` and connection rate limits consistent with available disk capacity.
