# Phase 2D.1K.14.1.7.6.4.1 Audit Deliverable 13
# Admission Permit Lifecycle & Semaphore Formal Verification

## 1. Executive Summary

This deliverable provides formal verification of the upload admission permit lifecycle in `server/src/services/uploadAdmissionService.js`.
It analyzes permit state transitions, concurrency bounds enforcement, queue fairness, and leak prevention.

---

## 2. Formal State Machine Analysis

An upload permit transitions through the following lifecycle states:

```
[ UNACQUIRED ]
       |
       |  acquire() (active < maxActive)
       +---------------------------------------------> [ ACTIVE ]
       |                                                    |
       |  acquire() (active >= maxActive, queue < maxQueue) |
       v                                                    |
 [ QUEUED (DLL) ]                                           |
       |                                                    |
       +--> (timeout/abort/drain) --> [ REJECTED ]          |
       |                                                    |
       +--> (head-of-line handoff) --> [ ACTIVE ]           |
                                           |                |
                                           +----------------+
                                           |
                                           | permit.release()
                                           v
                                     [ RELEASED ]
                                           |
                                           | (idempotent no-op)
                                           v
                                     [ RELEASED ]
```

### 2.1 State Verification
1. **Private Encapsulation**: Active state is encapsulated in private fields (`#released`, `#service`, `#releaser`). External consumers cannot mutate permit state directly.
2. **Idempotent Release**: Calling `permit.release()` multiple times executes the release logic exactly once; subsequent calls return immediately without decrementing active counters.
3. **Async / Explicit Disposal**: Supports `Symbol.dispose` and `Symbol.asyncDispose` for modern JavaScript `using` syntax.

---

## 3. FIFO Queue Fairness & Intrusive Doubly Linked List

`UploadAdmissionService` maintains waiting clients in a custom intrusive doubly linked list:
- **Head**: Next waiter to be granted admission.
- **Tail**: Most recently arrived waiter.
- **Fairness**: Strictly FIFO (First-In, First-Out).
- **Handoff Semantics**: When an active permit is released, if waiters are queued, the active slot is transferred directly to the head waiter without decrementing `activePermits` and re-incrementing. This prevents race conditions where a third thread might steal the slot.
- **Starvation Freedom**: Because the queue is FIFO and every waiter has a 30-second watchdog timeout (`defaultTimeoutMs = 30000`), no waiter can be starved indefinitely.

---

## 4. Parameter Validation & Bounds Clamping

The parameter validation function `parseBoundedInt` and the configuration object `UPLOAD_ADMISSION_BOUNDS` enforce:
- `activePermits`: Clamped between 1 and 50 (default: 10).
- `maxQueue`: Clamped between 0 and 500 (default: 50).
- `defaultTimeoutMs`: Clamped between 1,000ms and 300,000ms (default: 30,000ms).

Even if an operator configures invalid or negative environment variables (e.g. `UPLOAD_ADMISSION_MAX_CONCURRENT=-10`), the service clamps the value to safe operational ranges.
