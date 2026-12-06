# Cancellation and Permit Lifecycle

## Phase 2D.1K.14.1.7.6.3 — Deliverable 10

### 1. Executive Summary
This document specifies the lifecycle state machine of an `UploadPermit` and proves that client disconnects, AbortSignal triggers, queue timeouts, process shutdowns, and controller exceptions settle deterministically without memory, permit, or socket leaks.

---

### 2. State Machine Specification

```mermaid
stateDiagram-v2
    [*] --> WAITING: Active >= P and Waiters < Q
    [*] --> ADMITTED: Active < P
    [*] --> REJECTED_429: Active >= P and Waiters >= Q
    [*] --> REJECTED_503: Server is draining

    WAITING --> ADMITTED: Slot freed & FIFO handoff
    WAITING --> TIMEOUT_504: Wait time > timeoutMs
    WAITING --> CANCELLED_499: Client aborts (AbortSignal)
    WAITING --> DRAINING_503: Quiescence drain initiated

    ADMITTED --> ACTIVE: Controller begins execution
    ACTIVE --> RELEASED: Upload finishes / error in finally

    TIMEOUT_504 --> [*]: DLL unlinked, timer cleared
    CANCELLED_499 --> [*]: DLL unlinked, listener detached
    DRAINING_503 --> [*]: DLL unlinked, rejected
    REJECTED_429 --> [*]: Zero resources retained
    RELEASED --> [*]: Slot freed / handed off
```

---

### 3. Detailed Phase Analysis

#### Phase 1: Pre-Admission Cancellation
- If `signal.aborted` is true prior to calling `acquire()`, the service throws `AdmissionAbortedError` immediately without incrementing `activePermits` or `queuedWaiters`.

#### Phase 2: In-Queue Cancellation & Timeouts
- A waiting request is represented by a `WaiterNode` in the doubly linked list.
- If the client disconnects or aborts, `node.abortListener` fires:
  - Calls `node.unlink()` to splice out of the list in $O(1)$.
  - Clears `node.timeoutId`.
  - Decrements `this.queuedWaiters`.
  - Rejects the promise with `AdmissionAbortedError`.
- If the timeout expires before a slot is freed, `node.timeoutId` fires:
  - Removes the abort listener.
  - Calls `node.unlink()` in $O(1)$.
  - Decrements `this.queuedWaiters`.
  - Rejects the promise with `AdmissionTimeoutError`.

#### Phase 3: Post-Admission Race Elimination
- In the microtask boundary between handoff and resolution, `nextWaiter.settled = true` is set synchronously in `_releasePermit`.
- Even if an abort event fires concurrently during microtask dispatch, the settlement check `if (node.settled) return;` prevents double rejection or corrupted DLL linkage.

#### Phase 4: Release Settlement in `finally`
- Both `uploadAdmissionGate` (`res.on('finish'/'close')`), `submitResponse` (`finally`), and `withPermit` (`finally`) invoke `permit.release()`.
- The first invocation transitions `#released = true` and invokes `_releasePermit(permitId)`.
- All subsequent calls return `false` as a no-op, guaranteeing underflow immunity.
