# Upload Admission Service Architecture

## Phase 2D.1K.14.1.7.6.3 — Deliverable 07

### 1. Executive Summary
`UploadAdmissionService` (`server/src/services/uploadAdmissionService.js`) provides an in-memory, deterministic, resource-bounded admission control primitive that coordinates concurrent HTTP file uploads to remote S3 storage.
It resolves Observation A from Phase K.14.1.7.6.2 by strictly bounding active concurrent uploads ($P = 50$) and pending waiters ($Q = 100$), eliminating unbounded queue retention in Node's HTTP agent.

---

### 2. Service Architecture and Data Structures

```mermaid
classDiagram
    class UploadAdmissionService {
        +int maxActive
        +int maxQueue
        +int defaultTimeoutMs
        +int activePermits
        +int queuedWaiters
        +Map activePermitsMap
        +WaiterNode queueHead
        +WaiterNode queueTail
        +boolean isDraining
        +acquire(options) Promise~UploadPermit~
        +withPermit(options, fn) Promise
        +_releasePermit(permitId) boolean
        +drain(timeoutMs) Promise~boolean~
        +reset() void
        +getDiagnostics() Object
    }

    class UploadPermit {
        -service
        -permitId
        -acquiredAt
        -waitDurationMs
        -metadata
        -boolean released
        +get permitId()
        +get acquiredAt()
        +get waitDurationMs()
        +get metadata()
        +get isReleased()
        +release() boolean
        +Symbol.dispose()
        +Symbol.asyncDispose()
    }

    class WaiterNode {
        +string permitId
        +Function resolve
        +Function reject
        +Object options
        +int enqueuedAt
        +Timeout timeoutId
        +Function abortListener
        +WaiterNode prev
        +WaiterNode next
        +boolean settled
        +unlink() void
    }

    UploadAdmissionService "1" *-- "many" WaiterNode : manages FIFO queue
    UploadAdmissionService "1" o-- "many" UploadPermit : grants
    UploadPermit --> UploadAdmissionService : calls _releasePermit()
```

---

### 3. Queue Mechanics & $O(1)$ Operations
To ensure predictable sub-microsecond event-loop performance under heavy load:
1. **Intrusive Doubly Linked List**:
   - `_enqueue(node)` appends to tail in $O(1)$.
   - `_dequeueHead()` removes from head in $O(1)$.
   - `node.unlink()` detaches an aborted or timed-out waiter in $O(1)$ without scanning an array.
2. **Immediate Permit Handoff**:
   - When `_releasePermit(permitId)` is called, the service inspects `queueHead`.
   - If a valid waiter exists, the slot is immediately handed off to the waiter without decrementing `activePermits`.
   - The waiter promise resolves with a new `UploadPermit` carrying metadata and `waitDurationMs`.
   - If no queued waiters exist, `activePermits` is decremented by 1.

---

### 4. Typed Error Taxonomy

| Error Class | Code | Status Code | Meaning |
|---|---|---|---|
| `AdmissionQueueFullError` | `ERR_UPLOAD_ADMISSION_QUEUE_FULL` | 429 | Active capacity ($P$) and queue ($Q$) saturated; fail fast. |
| `AdmissionTimeoutError` | `ERR_UPLOAD_ADMISSION_TIMEOUT` | 504 | Waiter remained in queue longer than `timeoutMs`. |
| `AdmissionAbortedError` | `ERR_UPLOAD_ADMISSION_ABORTED` | 499 | Client aborted connection or request signal triggered. |
| `AdmissionDrainingError` | `ERR_UPLOAD_ADMISSION_DRAINING` | 503 | Server is shutting down or quiescing; reject uploads. |
| `AdmissionInvariantError` | `ERR_UPLOAD_ADMISSION_INVARIANT` | 500 | Internal consistency breach. |

---

### 5. Idempotent Release and Underflow Immunity
- Every `UploadPermit` encapsulates private `#released` boolean state.
- Calling `permit.release()` multiple times returns `false` after the first invocation.
- `UploadAdmissionService._releasePermit(permitId)` checks `this.activePermitsMap.has(permitId)`.
- If the permit ID is not found, `underflowCount` is incremented and no counter decrements occur.
- `activePermits` is strictly clamped at 0 via `Math.max(0, this.activePermits - 1)`.
