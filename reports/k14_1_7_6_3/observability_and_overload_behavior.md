# Observability and Overload Behavior

## Phase 2D.1K.14.1.7.6.3 — Deliverable 14

### 1. Executive Summary
This document specifies the operational telemetry, metric counters, diagnostic APIs, and HTTP client overload behaviors implemented in `UploadAdmissionService`.
The design strictly adheres to privacy and security standards: zero PII, zero filenames, zero raw storage keys, and bounded label cardinality.

---

### 2. Telemetry and Diagnostic API

`uploadAdmissionService.getDiagnostics()` exposes a structured snapshot of system concurrency and accounting:

```javascript
{
  config: {
    maxActive: 50,
    maxQueue: 100,
    defaultTimeoutMs: 30000
  },
  state: {
    activePermits: 14,
    queuedWaiters: 2,
    isDraining: false
  },
  counters: {
    totalAcquisitions: 1042,
    totalReleases: 1028,
    totalRejectionsQueueFull: 3,
    totalRejectionsDraining: 0,
    totalTimeouts: 1,
    totalAborts: 2,
    totalPermitsLeaked: 0,
    underflowCount: 0
  }
}
```

#### Diagnostic Counter Definitions:
- `totalAcquisitions`: Monotonic counter of all successfully granted permits.
- `totalReleases`: Monotonic counter of settled permit releases.
- `totalRejectionsQueueFull`: Count of requests rejected due to queue saturation ($P + Q$).
- `totalRejectionsDraining`: Count of requests rejected while server is shutting down.
- `totalTimeouts`: Count of requests that timed out while waiting in queue.
- `totalAborts`: Count of requests cancelled by client AbortSignal.
- `underflowCount`: Invariant monitor verifying zero illegal release attempts.

---

### 3. HTTP Client Overload Responses

All overload and failure responses are standardized with machine-readable codes and HTTP headers:

#### 3.1 Queue Full Rejection (HTTP 429)
- **Status**: `429 Too Many Requests`
- **Header**: `Retry-After: 5`
- **Body**:
  ```json
  {
    "success": false,
    "code": "ERR_UPLOAD_ADMISSION_QUEUE_FULL",
    "message": "Upload concurrency limit reached. Please retry in a few moments."
  }
  ```

#### 3.2 Queue Timeout Rejection (HTTP 504)
- **Status**: `504 Gateway Timeout`
- **Header**: `Retry-After: 5`
- **Body**:
  ```json
  {
    "success": false,
    "code": "ERR_UPLOAD_ADMISSION_TIMEOUT",
    "message": "Server timed out waiting for upload capacity."
  }
  ```

#### 3.3 Server Draining / Quiescing (HTTP 503)
- **Status**: `503 Service Unavailable`
- **Header**: `Retry-After: 15`
- **Body**:
  ```json
  {
    "success": false,
    "code": "ERR_UPLOAD_ADMISSION_DRAINING",
    "message": "Server is currently undergoing maintenance. Please retry shortly."
  }
  ```

#### 3.4 Client Aborted (HTTP 499)
- **Status**: `499 Client Closed Request`
- **Body**:
  ```json
  {
    "success": false,
    "code": "ERR_UPLOAD_ADMISSION_ABORTED",
    "message": "Upload admission canceled by client."
  }
  ```
