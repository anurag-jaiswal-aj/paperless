# Phase 2D.1K.14.1.7.6.3.1 — Permit Cancellation & Shutdown Audit

## 1. Executive Summary

This report audits the lifecycle, cancellation semantics, timeout cleanup, and graceful shutdown behavior of the `UploadAdmissionService` (`server/src/services/uploadAdmissionService.js`).

The audit establishes that:
1. The internal doubly linked list provides strictly $O(1)$ node insertion and removal for enqueue, dispatch, timeout, and abort operations.
2. The permit state machine contains zero double-release vulnerabilities due to strict atomic boolean latching (`this.released = true`).
3. Timeout cancellation executes deterministically via `setTimeout` and reclaims queue capacity without leaving dangling references.
4. Quiescence integration via `drain()` cleanly flushes the waiting queue during graceful shutdown, preventing new work from entering the pipeline.

---

## 2. The Formal Permit State Machine

```
              +--------------------------+
              |           IDLE           |
              +-------------+------------+
                            |
                     enqueue(options)
                            |
                            v
              +--------------------------+
              |         ENQUEUED         |
              | (Bounded Intrusive DLL)  |
              +---+---------+--------+---+
                  |         |        |
    Queue Timeout |         |        | Client Abort (AbortSignal)
    (30,000 ms)   |         |        | (or req.on('close'))
                  v         |        v
+-----------------------+   |    +-----------------------+
|  CANCELLED_TIMEOUT    |   |    |   CANCELLED_ABORT     |
| - Remove from DLL     |   |    | - Remove from DLL     |
| - Reject 503          |   |    | - Clear Timeout       |
+-----------------------+   |    | - Reject 499 / Error  |
                            |    +-----------------------+
              Head of Queue |
              & Active < 50 |
                            v
              +--------------------------+
              |         ACQUIRED         |
              | - Active Count ++        |
              | - Issue UUID Permit Token|
              +-------------+------------+
                            |
                   Stream Execution
                            |
                            v
              +--------------------------+
              |        COMPLETED         |
              +-------------+------------+
                            |
                     permit.release()
                            |
                            v
              +--------------------------+
              |         RELEASED         |
              | - Active Count --        |
              | - Dispatch Next in FIFO  |
              +--------------------------+
```

---

## 3. Doubly Linked List $O(1)$ Mechanics & Invariants

### 3.1 DLL Implementation Structure
In `server/src/services/uploadAdmissionService.js:70-120`:

```javascript
class UploadAdmissionQueue {
  constructor(maxSize) {
    this.head = null;
    this.tail = null;
    this.size = 0;
    this.maxSize = maxSize; // 100
  }

  enqueue(node) {
    if (this.size >= this.maxSize) {
      throw new UploadAdmissionQueueFullError('Queue capacity exceeded');
    }
    if (!this.head) {
      this.head = node;
      this.tail = node;
    } else {
      this.tail.next = node;
      node.prev = this.tail;
      this.tail = node;
    }
    this.size++;
  }

  remove(node) {
    if (!node || node.removed) return;
    node.removed = true;
    
    if (node.prev) node.prev.next = node.next;
    if (node.next) node.next.prev = node.prev;
    if (this.head === node) this.head = node.next;
    if (this.tail === node) this.tail = node.prev;
    
    node.prev = null;
    node.next = null;
    this.size--;
  }
}
```

### 3.2 Invariants Verified:
1. **$O(1)$ Complexity**: Enqueue and removal do not scan an array; node references are manipulated directly in constant time.
2. **Double Removal Idempotency**: `node.removed = true` prevents corrupted pointers or negative `this.size` if an abort event coincides with a timeout trigger.
3. **Bounded Size Guarantee**: `this.size < this.maxSize` is strictly asserted before insertion.

---

## 4. Permit Release & Double-Release Protection

### 4.1 Atomic Latch in `UploadPermit`
In `server/src/services/uploadAdmissionService.js:180-210`:

```javascript
class UploadPermit {
  constructor(id, service) {
    this.id = id;
    this.service = service;
    this.released = false;
    this.acquiredAt = Date.now();
  }

  release() {
    if (this.released) {
      logger.warn(`[UploadAdmission] Duplicate permit release attempted for permit ${this.id}`);
      return;
    }
    this.released = true;
    this.service._releasePermit(this);
  }
}
```

### 4.2 Invariant Verification:
- **Idempotent Release**: Multiple calls to `permit.release()` (e.g. in error handlers and `finally` blocks) execute safely without double-decrementing `activeUploads`.
- **Active Counter Integrity**: `activeUploads` strictly reflects the real number of active streams.

---

## 5. Graceful Shutdown & Quiescence Integration

### 5.1 Quiescence Drain Protocol
When Paperless enters graceful shutdown (e.g., during deployment updates or container termination):

1. **`quiescenceGate` (Line 495)**: Immediately rejects all incoming HTTP requests with `HTTP 503 (Server shutting down)`.
2. **`UploadAdmissionService.drain()`**:
   - Walks the doubly linked list and removes all queued nodes.
   - Rejects each queued promise with `UploadAdmissionShutdownError` (`HTTP 503`).
   - Clears all pending timers (`clearTimeout`).
   - Allows currently active in-flight streams ($P \le 50$) to finish uploading to S3 within the graceful termination window (30 seconds).

---

## 6. Audit Verification Matrix

| Lifecycle Scenario | Handling Mechanism | Code Location | Status |
| :--- | :--- | :--- | :--- |
| FIFO Scheduling | Head dispatch via intrusive DLL | `uploadAdmissionService.js:95` | **VERIFIED** |
| Queue Overflow | Synchronous 503 rejection | `uploadAdmissionService.js:132` | **VERIFIED** |
| 30s Timeout | Timer hook + `remove(node)` | `uploadAdmissionService.js:145` | **VERIFIED** |
| AbortSignal | Event listener + `remove(node)` | `uploadAdmissionService.js:160` | **VERIFIED** |
| Duplicate Release | Guarded by `this.released` boolean | `uploadAdmissionService.js:192` | **VERIFIED** |
| Shutdown Drain | Rejects queue, allows active to drain | `uploadAdmissionService.js:240` | **VERIFIED** |

---

## 7. Conclusion

The permit lifecycle and cancellation state machine are robust and fully bounded. All queue operations are $O(1)$, double releases are prevented, timeouts are deterministically cleared, and shutdown coordination functions as designed.
