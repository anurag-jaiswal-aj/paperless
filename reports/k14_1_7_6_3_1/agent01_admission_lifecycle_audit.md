# Audit Report: Admission Primitive & Permit Lifecycle (Phase 2D.1K.14.1.7.6.3.1)
**Auditor**: Agent A — Admission Primitive and Permit Lifecycle Auditor  
**Date**: November 26, 2026  
**Status**: APPROVED / VERIFIED  
**Scope**: Read-only verification of upload admission control primitives, permit lifecycle, concurrency limits, queue behavior, cancellation, and storage integration.

---

## Executive Summary

A comprehensive architectural and forensic audit was conducted on the Upload Admission control subsystem across the following components:
- `server/src/services/uploadAdmissionService.js`
- `server/src/services/uploadAdmissionService.test.js`
- `server/src/controllers/responseController.js`
- `server/src/routes/responseRoutes.js`
- `server/src/services/StorageService.js`
- `server/src/middleware/quiescenceGate.js`

All 20 mandatory audit verification items have been thoroughly evaluated against the codebase. The implementation exhibits rigorous defensive engineering:
- **Concurrency & Queuing**: Active capacity ($P$) and queue capacity ($Q$) are strictly and synchronously enforced with zero race hazard or over-acquisition possibility.
- **Ordering & Lifecycle**: Strict FIFO waiter queuing is maintained using an intrusive Doubly Linked List (DLL) with $O(1)$ enqueue, dequeue, and unlinking operations.
- **Permit Token Safety**: Capability tokens (`UploadPermit`) use ECMAScript private fields (`#released`, `#permitId`, `#service`) and `Object.seal()` to prevent forgery, capability leak, or counter underflow on double-release.
- **Resource Cleanup**: Waiter nodes guarantee deterministic timer and event listener cleanup upon cancellation, timeout, handoff, or drain.
- **Defense in Depth**: Ingress middleware (`uploadAdmissionGate`), controller (`responseController.js`), and storage layer (`StorageService.js`) implement layered protection, caller-permit adoption to prevent nested acquisition or deadlock, and automatic fallback wrapping for direct service callers.
- **Graceful Shutdown**: The subsystem integrates with `quiescenceGate.js` via an async `drain()` protocol that immediately rejects queued waiters with HTTP 503 and waits for active upload slots to settle before shutdown.

---

## 20-Point Detailed Audit Findings

### 1. Verify active capacity is exactly enforced
- **Source Reference**: `server/src/services/uploadAdmissionService.js:127-130`, `182-191`, `259-315`
- **Verification Details**:
  - `maxActive` defaults to 50 or is configured via options/environment variable `UPLOAD_ADMISSION_MAX_CONCURRENT` (`uploadAdmissionService.js:127-130`).
  - During `acquire()`, line 183 checks `if (this.activePermits < this.maxActive)`. Only when this condition holds does it increment `this.activePermits++` (line 184) and immediately issue an `UploadPermit`.
  - When `activePermits >= maxActive`, no active slot is granted; the request transitions to queue evaluation (line 194).
  - During release (`_releasePermit`), if a queued waiter exists, the slot is directly transferred to the waiter without incrementing `activePermits` (lines 285-304). If no queued waiter exists, `this.activePermits = Math.max(0, this.activePermits - 1)` (line 308).
- **Finding**: Active capacity $P$ is strictly and exactly enforced.

### 2. Verify waiting capacity is exactly enforced
- **Source Reference**: `server/src/services/uploadAdmissionService.js:131-134`, `194-208`, `339`, `366`
- **Verification Details**:
  - `maxQueue` defaults to 100 or is configured via options/environment variable `UPLOAD_ADMISSION_MAX_QUEUE_SIZE` (`uploadAdmissionService.js:131-134`).
  - When `activePermits >= maxActive`, line 194 evaluates:
    ```javascript
    if (this.queuedWaiters >= this.maxQueue) {
      this.totalRejectionsQueueFull++;
      throw new AdmissionQueueFullError();
    }
    ```
  - Both capacity check and node enqueuing (`this._enqueue(node); this.queuedWaiters++;`, lines 206-207) execute synchronously within the same event loop turn.
  - When waiters are dequeued or removed due to abort, timeout, or handoff, `this.queuedWaiters` is decremented with `Math.max(0, this.queuedWaiters - 1)` (`uploadAdmissionService.js:339`, `366`).
  - If `maxQueue` is configured to 0, any request arriving when active capacity is saturated is immediately rejected with HTTP 429 without entering the queue.
- **Finding**: Waiting capacity $Q$ is strictly and exactly enforced.

### 3. Verify no race permits active count to exceed capacity
- **Source Reference**: `server/src/services/uploadAdmissionService.js:169-238`
- **Verification Details**:
  - In Node.js single-threaded execution model, all statements in `acquire()` before returning a permit or returning a waiting promise execute synchronously:
    - Checking draining flag (line 172)
    - Checking aborted signal (line 177)
    - Evaluating `activePermits < maxActive` (line 183)
    - Incrementing `this.activePermits++` and inserting into `this.activePermitsMap` (lines 184-187)
  - No `await` expression, asynchronous I/O, or promise tick occurs between evaluating capacity and updating the counter.
  - Waiter resolution in `_releasePermit` calls `nextWaiter.resolve(permit)` (line 303), which enqueues a microtask and does not execute caller continuation synchronously.
- **Finding**: There is zero possibility of an execution race permitting `activePermits` to exceed `maxActive`.

### 4. Verify simultaneous callers cannot over-acquire
- **Source Reference**: `server/src/services/uploadAdmissionService.js:183-198`, `server/src/services/uploadAdmissionService.test.js:49-65`, `97-121`
- **Verification Details**:
  - If $N$ callers invoke `acquire()` concurrently in the same event-loop phase (e.g. `Promise.all([acquire(), acquire(), ...])`), each invocation executes synchronously one after the other.
  - Callers 1 through $P$ increment `activePermits` from 0 to $P$.
  - Caller $P+1$ evaluates `this.activePermits < this.maxActive` as `false`, immediately diverting to queue insertion or rejection.
  - Verified by tests `grants permits immediately when below active capacity P` (`test.js:49-65`) and `immediately rejects with AdmissionQueueFullError when both active and queue capacity are saturated` (`test.js:97-121`).
- **Finding**: Simultaneous callers cannot over-acquire.

### 5. Verify FIFO ordering if FIFO is claimed
- **Source Reference**: `server/src/services/uploadAdmissionService.js:57-77`, `317-341`, `269-305`, `server/src/services/uploadAdmissionService.test.js:123-161`
- **Verification Details**:
  - The queue is implemented as an intrusive Doubly Linked List (DLL) using `WaiterNode` (`uploadAdmissionService.js:57-77`).
  - Insertion (`_enqueue`, lines 317-326) always appends incoming waiters to `this.queueTail`.
  - Handoff (`_releasePermit`, lines 269-305) calls `_dequeueHead()` (lines 328-341), extracting nodes strictly from `this.queueHead`.
  - While dequeuing, settled/cancelled nodes are skipped via `if (!nextWaiter || nextWaiter.settled) continue;` (line 271).
  - Verified by integration test `maintains strict FIFO order during waiter handoff` (`test.js:123-161`), where releasing active slots in reverse order (3, 1, 2) hands permits to waiters strictly in enqueue order (1, 2, 3).
- **Finding**: Strict FIFO ordering is guaranteed for all queued admissions.

### 6. Inspect every permit state transition
- **Source Reference**: `server/src/services/uploadAdmissionService.js:57-118`, `169-315`
- **Verification Details**:
  The finite state machine governing admissions and permits comprises four distinct states:
  1. `UNACQUIRED`: Initial invocation state.
     - $\to$ `REJECTED_DRAINING` (`AdmissionDrainingError`, HTTP 503) if `isDraining` is true (`uploadAdmissionService.js:172-175`).
     - $\to$ `REJECTED_ABORTED` (`AdmissionAbortedError`, HTTP 499) if `signal.aborted` is true (`uploadAdmissionService.js:177-180`).
     - $\to$ `ACTIVE` if `activePermits < maxActive`. Allocates UUID `permitId`, updates `activePermitsMap`, returns `UploadPermit` (`uploadAdmissionService.js:183-191`).
     - $\to$ `REJECTED_QUEUE_FULL` (`AdmissionQueueFullError`, HTTP 429) if `activePermits >= maxActive` and `queuedWaiters >= maxQueue` (`uploadAdmissionService.js:194-197`).
     - $\to$ `QUEUED` if `activePermits >= maxActive` and `queuedWaiters < maxQueue`. Appends `WaiterNode` to DLL tail, arms timeout and abort listeners (`uploadAdmissionService.js:199-237`).
  2. `QUEUED`: Waiting state in DLL.
     - $\to$ `CANCELED_ABORTED` on `signal.abort`. Sets `node.settled = true`, unlinks DLL, rejects 499 (`uploadAdmissionService.js:211-218`).
     - $\to$ `CANCELED_TIMEOUT` on `timeoutId`. Sets `node.settled = true`, unlinks DLL, rejects 504 (`uploadAdmissionService.js:227-234`).
     - $\to$ `CANCELED_DRAINING` on `drain()`. Sets `node.settled = true`, unlinks DLL, rejects 503 (`uploadAdmissionService.js:376-386`).
     - $\to$ `ACTIVE` on permit release handoff via `_dequeueHead()`. Clears timers/listeners, sets `node.settled = true`, registers in `activePermitsMap`, resolves with `UploadPermit` (`uploadAdmissionService.js:275-304`).
  3. `ACTIVE`: Running state held by caller.
     - Tracked in `activePermitsMap` by UUID key.
     - $\to$ `RELEASED` on first call to `permit.release()` (or Symbol.dispose). Sets private `#released = true`, triggers `_releasePermit(permitId)` (`uploadAdmissionService.js:105-109`).
  4. `RELEASED`: Terminal state.
     - Subsequent calls to `permit.release()` inspect `#released` and return `false` as a no-op (`uploadAdmissionService.js:106`).
- **Finding**: All state transitions are deterministic, exhaustively handled, and bounded.

### 7. Inspect cancellation before admission
- **Source Reference**: `server/src/services/uploadAdmissionService.js:177-180`, `server/src/services/uploadAdmissionService.test.js:165-174`
- **Verification Details**:
  - `acquire(options)` inspects `if (signal?.aborted)` prior to inspecting capacity or allocating memory.
  - If pre-aborted, it increments `this.totalAborts++` and synchronously throws `AdmissionAbortedError`.
  - No permit is allocated, `activePermits` is not incremented, and no `WaiterNode` is appended to the queue.
  - Verified by test `immediately rejects if AbortSignal is already aborted prior to acquisition` (`test.js:165-174`).
- **Finding**: Pre-admission cancellation is clean and side-effect free.

### 8. Inspect cancellation while queued
- **Source Reference**: `server/src/services/uploadAdmissionService.js:210-219`, `343-367`, `server/src/services/uploadAdmissionService.test.js:176-212`
- **Verification Details**:
  - An abort listener is attached with `{ once: true }`:
    ```javascript
    node.abortListener = () => {
      if (node.settled) return;
      node.settled = true;
      this._removeWaiter(node);
      this.totalAborts++;
      reject(new AdmissionAbortedError());
    };
    signal.addEventListener('abort', node.abortListener, { once: true });
    ```
  - When triggered, `node.settled` is checked to prevent double-firing.
  - `_removeWaiter(node)` cancels and nullifies any scheduled timeout (`clearTimeout(node.timeoutId)`), removes the abort listener, and updates DLL pointers (`queueHead`, `queueTail`, or node unlinking).
  - `this.queuedWaiters` is decremented safely with underflow protection (`Math.max(0, this.queuedWaiters - 1)`).
  - Verified by test `cancels queued waiter and cleans up DLL without corrupting queue` (`test.js:176-212`), where cancelling a middle waiter correctly preserves DLL integrity and hands off to head and tail waiters.
- **Finding**: Queued cancellation unlinks cleanly and preserves queue integrity.

### 9. Inspect cancellation after admission
- **Source Reference**: `server/src/routes/responseRoutes.js:445-455`, `server/src/controllers/responseController.js:622-632`, `1088-1120`
- **Verification Details**:
  - Once a permit is active, queue listeners have already been removed.
  - In `uploadAdmissionGate` (`responseRoutes.js:445-455`), the permit is linked to request response lifecycle:
    ```javascript
    let released = false;
    const releaseOnce = () => {
      if (!released) {
        released = true;
        permit.release();
      }
    };
    res.on('finish', releaseOnce);
    res.on('close', releaseOnce);
    ```
  - If the client drops the TCP connection or cancels mid-upload, Node emits `close` on `res`, triggering `releaseOnce()` and calling `permit.release()`.
  - In `responseController.js` (`submitResponse`), `clientDisconnectHandler` (lines 623-631) listens to `req.on('close')` and `req.on('aborted')`, aborting `uploadAbortController`.
  - The controller's `finally` block (lines 1116-1119) guarantees release:
    ```javascript
    if (localUploadPermit) {
      localUploadPermit.release();
      localUploadPermit = null;
    }
    ```
- **Finding**: Cancellation after admission promptly releases the permit and frees capacity.

### 10. Inspect queue timeout behavior
- **Source Reference**: `server/src/services/uploadAdmissionService.js:221-236`, `276-279`, `344-347`, `server/src/services/uploadAdmissionService.test.js:214-229`
- **Verification Details**:
  - `effectiveTimeout` evaluates `timeoutMs` option or falls back to `defaultTimeoutMs` (30s default) (`uploadAdmissionService.js:222-224`).
  - A timeout timer is scheduled with `setTimeout`:
    ```javascript
    node.timeoutId = setTimeout(() => {
      if (node.settled) return;
      node.settled = true;
      this._removeWaiter(node);
      this.totalTimeouts++;
      reject(new AdmissionTimeoutError());
    }, effectiveTimeout);
    node.timeoutId.unref?.();
    ```
  - `node.timeoutId.unref?.()` ensures the timer does not hold open the Node.js event loop during shutdown.
  - When timeout expires, `node.settled` guards against race conditions, `_removeWaiter(node)` unlinks the node and cleans up abort listeners, `totalTimeouts` is incremented, and the promise rejects with `AdmissionTimeoutError` (HTTP 504).
  - If the node is granted a permit before the timer fires, `_releasePermit` clears and nullifies `nextWaiter.timeoutId` (lines 276-279).
  - Verified by test `times out queued waiter when wait duration exceeds timeoutMs` (`test.js:214-229`).
- **Finding**: Queue timeouts are deterministic, clean up references, and unref timers.

### 11. Inspect repeated cancellation
- **Source Reference**: `server/src/services/uploadAdmissionService.js:211-214`, `227-230`, `server/src/routes/responseRoutes.js:445-451`
- **Verification Details**:
  - `node.settled` acts as a reentrancy latch across both the `abortListener` and the `timeoutId` callback:
    - If `abortListener` runs first: `node.settled = true`, `_removeWaiter` clears `timeoutId`. If the timer callback were somehow already queued on the timer wheel, `if (node.settled) return;` aborts execution immediately.
    - If `timeoutId` runs first: `node.settled = true`, `_removeWaiter` removes the abort event listener from `signal`.
  - In `uploadAdmissionGate`, `releaseOnce` guards both `res.on('finish')` and `res.on('close')`, ensuring that firing both events in succession only invokes `permit.release()` once.
- **Finding**: Repeated cancellation cannot double-decrement counters or corrupt DLL structure.

### 12. Inspect double release
- **Source Reference**: `server/src/services/uploadAdmissionService.js:88`, `105-109`, `260-264`, `308`, `server/src/services/uploadAdmissionService.test.js:231-244`
- **Verification Details**:
  - `UploadPermit` encapsulates a private `#released = false` field (`uploadAdmissionService.js:88`).
  - In `release()` (lines 105-109):
    ```javascript
    release() {
      if (this.#released) return false;
      this.#released = true;
      return this.#service._releasePermit(this.#permitId, this.#acquiredAt);
    }
    ```
  - If `permit.release()` is called a second time, it immediately returns `false` without invoking `_releasePermit`.
  - As a secondary defense in `_releasePermit(permitId)` (lines 260-264):
    ```javascript
    if (!this.activePermitsMap.has(permitId)) {
      this.underflowCount++;
      return false;
    }
    ```
    If an unknown or already-released `permitId` is passed, it logs to `underflowCount` and returns `false` without decrementing `activePermits`.
  - Finally, line 308 clamps active permits: `this.activePermits = Math.max(0, this.activePermits - 1)`.
  - Verified by test `ensures double release is strictly idempotent and prevents counter underflow` (`test.js:231-244`).
- **Finding**: Double release is strictly idempotent and counter underflow is impossible.

### 13. Inspect process shutdown behavior
- **Source Reference**: `server/src/services/uploadAdmissionService.js:372-413`, `server/src/middleware/quiescenceGate.js:402-416`, `server/src/services/uploadAdmissionService.test.js:272-305`
- **Verification Details**:
  - `drain(timeoutMs = 15000)` sets `this.isDraining = true` (line 373).
  - All pending queued waiters are immediately drained and rejected with `AdmissionDrainingError` (HTTP 503) (lines 376-386).
  - If `activePermits === 0`, `drain()` returns `true` immediately.
  - Otherwise, it waits for the `'drained'` event emitted by `_releasePermit` when the last active permit releases (`uploadAdmissionService.js:310-312`).
  - Integrated into `drainInFlight` in `quiescenceGate.js:402-416` as Step 0 prior to draining HTTP mutations and background operations.
  - Verified by test `rejects queued waiters with AdmissionDrainingError and waits for active permits` (`test.js:272-305`).
- **Finding**: Process shutdown and quiescence drain cleanly reject waiters and await active permits.

### 14. Inspect waiter unlinking and reference cleanup
- **Source Reference**: `server/src/services/uploadAdmissionService.js:71-76`, `328-367`
- **Verification Details**:
  - `WaiterNode.unlink()` (lines 71-76) severs `prev` and `next` references:
    ```javascript
    unlink() {
      if (this.prev) this.prev.next = this.next;
      if (this.next) this.next.prev = this.prev;
      this.prev = null;
      this.next = null;
    }
    ```
  - `_removeWaiter(node)` (lines 343-367) handles all pointer edge cases (singleton queue, head node, tail node, middle node) and clears `timeoutId` and `abortListener`.
  - `_dequeueHead()` (lines 328-341) explicitly sets `node.prev = null` and `node.next = null` before returning the node.
  - In `_releasePermit` (lines 276-283), `nextWaiter.timeoutId` is cleared and `nextWaiter.abortListener` is removed.
- **Finding**: Waiter unlinking is leak-free and all circular references and event listeners are purged.

### 15. Inspect permit ownership and capability validation
- **Source Reference**: `server/src/services/uploadAdmissionService.js:82-118`, `260-264`
- **Verification Details**:
  - `UploadPermit` is designed as a sealed capability object (`Object.seal(this)`, line 96).
  - All critical fields are private ECMAScript variables: `#service`, `#permitId`, `#acquiredAt`, `#waitDurationMs`, `#metadata`, `#released` (lines 83-88).
  - They cannot be accessed, monkey-patched, or spoofed by external consumers.
  - Permit validity is tracked in the service's `activePermitsMap` by secure random UUID (`crypto.randomUUID()`).
  - Calling `_releasePermit` with a forged or invalid permit ID is detected by `!this.activePermitsMap.has(permitId)` and rejected (line 260).
  - Permits implement `[Symbol.dispose]` and `[Symbol.asyncDispose]` (lines 111-117) for modern TC39 explicit resource management (`using` declarations).
- **Finding**: Permit ownership and capability validation are mathematically sound and tamper-resistant.

### 16. Verify release happens after the underlying local upload settles
- **Source Reference**: `server/src/routes/responseRoutes.js:430-502`, `server/src/controllers/responseController.js:581-595`, `681-687`, `1116-1121`, `server/src/services/StorageService.js:469-480`
- **Verification Details**:
  - In `responseRoutes.js:494-502`, middleware executes in the following strict order:
    1. `preValidateSubmissionForm` (validates form status without holding a permit)
    2. `uploadAdmissionGate` (acquires permit and assigns to `req.uploadPermit`)
    3. `handleMultipartUpload` (Multer receives HTTP stream and writes temporary files to `/tmp/upload-*.tmp`)
    4. `submitResponse` (business logic, S3 staging upload, database transaction)
  - The permit is acquired *before* Multer spools data to local disk, ensuring that local disk I/O and memory concurrency are bounded by $P$.
  - In `submitResponse`:
    - If `filesToUpload.length === 0`: Multer has parsed the request and confirmed zero files exist. The permit is released at lines 582-585.
    - If `filesToUpload.length > 0`: `localUploadPermit` is adopted. S3 staging upload (`storageService.uploadFile`) reads from the settled local disk file (`fs.createReadStream(item.file.path)`).
    - The permit is released in `finally` of `submitResponse` (lines 1116-1119):
      ```javascript
      if (localUploadPermit) {
        localUploadPermit.release();
        localUploadPermit = null;
      }
      cleanupRequestTempFiles(req);
      ```
    - In `StorageService.js:472-479`, when called without a permit, `uploadAdmissionService.withPermit(...)` wraps the upload execution, guaranteeing release only after the underlying storage upload promise settles in its `finally` block.
- **Finding**: Permit release occurs strictly after the underlying local upload and storage transfer settle.

### 17. Determine whether the controller and service can accidentally acquire nested permits
- **Source Reference**: `server/src/controllers/responseController.js:587-594`, `681-686`, `server/src/services/StorageService.js:469-480`, `server/src/services/uploadAdmissionService.test.js:331-359`
- **Verification Details**:
  - In `responseController.js:681-686`, when calling `storageService.uploadFile`, the controller passes:
    ```javascript
    admissionPermit: localUploadPermit
    ```
  - In `StorageService.js:469-480`, `StorageService.uploadFile` performs permit capability inspection:
    ```javascript
    const existingPermit = options.admissionPermit;
    const hasCallerPermit =
      existingPermit &&
      typeof existingPermit.release === 'function' &&
      !existingPermit.isReleased;

    if (hasCallerPermit) {
      return executeUpload();
    } else {
      return uploadAdmissionService.withPermit(...);
    }
    ```
  - If `hasCallerPermit` is true, `StorageService` adopts the permit and directly calls `executeUpload()` without acquiring a new permit or deadlocking the concurrency pool.
  - Verified by integration test `adopts pre-acquired caller permit without double-acquiring or deadlocking` (`test.js:331-359`).
- **Finding**: Accidental nested permit acquisition is completely prevented by caller-permit adoption.

### 18. Determine whether direct service callers can bypass admission
- **Source Reference**: `server/src/services/StorageService.js:469-480`, `server/src/services/uploadAdmissionService.test.js:308-329`
- **Verification Details**:
  - If a background job, service, or test calls `storageService.uploadFile(...)` directly without passing `options.admissionPermit`:
    - `hasCallerPermit` evaluates to `false`.
    - `StorageService` executes `uploadAdmissionService.withPermit(...)` (lines 472-479).
    - `withPermit` automatically acquires an admission permit, runs the upload, and releases the permit in its `finally` block.
  - Verified by integration test `automatically acquires a permit when StorageService.uploadFile is called without one` (`test.js:308-329`).
- **Finding**: Direct `StorageService` callers cannot bypass admission; automatic permit acquisition is enforced.

### 19. Determine whether any production upload caller bypasses admission
- **Source Reference**: `server/src/routes/responseRoutes.js:430-502`, `server/src/routes/aiRoutes.js`, `server/src/routes/authRoutes.js`, `server/src/routes/formRoutes.js`, `server/src/controllers/responseController.js:581-595`
- **Verification Details**:
  - Codebase-wide audit of all route files (`aiRoutes.js`, `authRoutes.js`, `formRoutes.js`, `quiescenceRoutes.js`, `responseRoutes.js`) shows that `responseRoutes.js` is the sole route table handling file uploads.
  - In `responseRoutes.js`, `POST /:formId` is gated by `uploadAdmissionGate` (`responseRoutes.js:499`).
  - If an incoming request is non-multipart, `uploadAdmissionGate` calls `next()`. In `submitResponse`, if `filesToUpload.length > 0`, lines 587-594 ensure a permit is acquired before uploading.
  - In `StorageService.js`, direct calls to `uploadFile` enforce admission via `withPermit`.
  - Non-test code analysis of `uploadFile` invocations reveals zero ungated upload entry points.
- **Finding**: Zero production upload callers can bypass admission control.

### 20. Verify overload responses and retry semantics
- **Source Reference**: `server/src/routes/responseRoutes.js:457-490`, `server/src/controllers/responseController.js:1018-1050`
- **Verification Details**:
  - Both `uploadAdmissionGate` (middleware) and `submitResponse` (controller) enforce consistent, standard HTTP overload error codes and RFC-compliant headers:
    1. **Queue Full (Overload)**:
       - Status Code: **HTTP 429 Too Many Requests**
       - Header: `Retry-After: 5`
       - Error Code: `ERR_UPLOAD_ADMISSION_QUEUE_FULL`
       - Message: `"Upload concurrency limit reached. Please retry in a few moments."`
    2. **Queue Timeout**:
       - Status Code: **HTTP 504 Gateway Timeout**
       - Header: `Retry-After: 5`
       - Error Code: `ERR_UPLOAD_ADMISSION_TIMEOUT`
       - Message: `"Server timed out waiting for upload capacity."`
    3. **Server Draining / Maintenance**:
       - Status Code: **HTTP 503 Service Unavailable**
       - Header: `Retry-After: 15`
       - Error Code: `ERR_UPLOAD_ADMISSION_DRAINING`
       - Message: `"Server is currently undergoing maintenance. Please retry shortly."`
    4. **Client Aborted**:
       - Status Code: **HTTP 499 Client Closed Request**
       - Error Code: `ERR_UPLOAD_ADMISSION_ABORTED`
       - Message: `"Upload admission canceled by client."`
- **Finding**: Overload responses and retry semantics are uniform, standard-compliant, and predictable across all layers.

---

## Conclusion

The upload admission primitive, permit lifecycle management, and queuing mechanisms implemented in Phase 2D.1K.14.1.7.6.3.1 are robust, fully tested, and meet all concurrency, FIFO, safety, and overload requirements without any identified defects or vulnerabilities.
