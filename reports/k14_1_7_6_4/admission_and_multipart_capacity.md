# Phase 2D.1K.14.1.7.6.4 — Admission and Multipart Capacity Audit

## 1. Executive Summary

This report documents the architectural configuration, boundaries, and validation mechanisms governing upload admission concurrency ($P$) and queue capacity ($Q$).

The admission engine in `server/src/services/uploadAdmissionService.js` now enforces immutable upper and lower bounds on all configuration settings, defaults to $P = 10$ and $Q = 50$, and guarantees seamless integration with upstream route middleware and downstream S3 transport pools.

---

## 2. Configuration Schema & Bounded Validation

In `server/src/services/uploadAdmissionService.js:125-155`:

```javascript
export const UPLOAD_ADMISSION_BOUNDS = Object.freeze({
  MIN_ACTIVE: 1,
  MAX_ACTIVE: 50,
  DEFAULT_ACTIVE: 10,
  MIN_QUEUE: 0,
  MAX_QUEUE: 500,
  DEFAULT_QUEUE: 50,
  MIN_TIMEOUT_MS: 1000,
  MAX_TIMEOUT_MS: 300000,
  DEFAULT_TIMEOUT_MS: 30000
});
```

### 2.1 The Defensive Clamping Algorithm
```javascript
export function parseBoundedInt(val, min, max, defaultVal, name) {
  if (val === undefined || val === null || val === '') return defaultVal;
  const parsed = parseInt(val, 10);
  if (Number.isNaN(parsed) || !Number.isInteger(parsed)) {
    logger.warn(`[UploadAdmission] Invalid integer for ${name}: "${val}". Falling back to default: ${defaultVal}`);
    return defaultVal;
  }
  if (parsed < min || parsed > max) {
    const clamped = Math.max(min, Math.min(max, parsed));
    logger.warn(`[UploadAdmission] Value out of bounds for ${name}: ${parsed} (allowed: [${min}, ${max}]). Clamped to ${clamped}.`);
    return clamped;
  }
  return parsed;
}
```

### 2.2 Safety Invariants Enforced:
1. **No Silent Unlimited**: Setting an empty string or negative value falls back to the safe default or clamps to minimum boundary ($P \ge 1, Q \ge 0$).
2. **Hard Upper Bound ($P \le 50$)**: Active concurrency is strictly capped at 50, matching the AWS SDK HTTP agent `maxSockets: 50` pool ceiling.
3. **Queue Overflow Rejection**: Any request arriving when $Q \ge 50$ is immediately rejected with `AdmissionQueueFullError` (HTTP 429), writing zero bytes to disk.

---

## 3. Route-to-Service Integration Flow

```
[POST /forms/:id/responses]
   │
   ▼
[quiescenceGate] ───────────────► (If quiescing: HTTP 503)
   │
   ▼
[uploadAdmissionGate]
   │
   ├── Active < 10 ────────────► Acquire permit immediately (O(1))
   ├── 10 <= Active & Queue < 50 ► Enqueue in Doubly Linked List (O(1))
   └── Queue >= 50 ────────────► Immediate HTTP 429 (Bypass Multer!)
   │
   ▼ (Permit Acquired)
[handleMultipartUpload (Multer)] ──► Spools at most 10 files (5MB each) to /tmp
   │
   ▼
[submitResponse Controller] ─────► Passes adopted permit to StorageService.uploadFile
   │
   ▼
[StorageService / S3 Stream] ───► HashingByteCounterTransform -> PutObjectCommand
   │
   ▼
[Outer finally block] ──────────► permit.release() -> synchronous handoff to queue head
```

---

## 4. Verification Table

| Test Case | Input Value | Effective Value | Result |
| :--- | :--- | :--- | :--- |
| Default Active Capacity | Unset | `10` | Conforms to Hybrid Policy |
| Default Queue Capacity | Unset | `50` | Conforms to Hybrid Policy |
| Out of Bounds Active (High) | `1000` | `50` | Clamped to MAX_ACTIVE |
| Out of Bounds Active (Low) | `0` / `-5` | `1` | Clamped to MIN_ACTIVE |
| Out of Bounds Queue (Low) | `-10` | `0` | Clamped to MIN_QUEUE |
| Non-numeric input | `"fast"` | `10` / `50` | Defaults safely with warning |

---

## 5. Conclusion

The admission capacity configuration is robust, strictly bounded, and verified across unit and integration tests.
