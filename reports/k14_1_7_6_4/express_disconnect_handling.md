# Phase 2D.1K.14.1.7.6.4 — Express 4 Client Disconnect Handling Audit

## 1. Executive Summary

This report documents the design, verification, and safety invariants of client disconnect handling in Express 4.x.

The audit previously identified that Express 4 does not expose native `req.signal` on `IncomingMessage`. In Phase 2D.1K.14.1.7.6.4, an explicit `AbortController` bridge was implemented in `uploadAdmissionGate` (`server/src/routes/responseRoutes.js:435-455`). This bridge listens to `req.on('close')`, checks `if (!req.complete)` to differentiate premature client termination from normal request completion, aborts queued waiters in $O(1)$, and safely detaches upon admission.

---

## 2. The Express 4 Lifecycle Challenge

In Express 4 / Node.js HTTP servers:
1. `req.signal` is `undefined`.
2. The `'close'` event on `req` is emitted whenever the underlying TCP socket closes.
3. Crucially, a socket `'close'` event fires **both** when a client abruptly disconnects AND when a normal HTTP request finishes reading its payload and the socket is closed or reused.
4. Mistaking a normal `'close'` event for an abort would erroneously cancel valid, completed uploads!

---

## 3. The Verified Implementation Pattern

In `server/src/routes/responseRoutes.js:430-465`:

```javascript
export const uploadAdmissionGate = async (req, res, next) => {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return next();
  }

  // Handle client disconnection in Express 4 where req.signal is undefined
  const abortController = new AbortController();
  const onClientDisconnect = () => {
    // Only abort if the client connection terminated before the request body completed
    if (!req.complete) {
      abortController.abort(new Error('Client disconnected before upload admission'));
    }
  };
  req.on('close', onClientDisconnect);

  try {
    const permit = await uploadAdmissionService.acquire({
      signal: req.signal || abortController.signal,
      timeoutMs: 30000,
      metadata: { formId: req.params?.formId, ip: req.ip }
    });

    // Detach listener immediately upon admission
    req.removeListener('close', onClientDisconnect);
    req.uploadPermit = permit;

    let released = false;
    const releaseOnce = () => {
      if (!released) {
        released = true;
        permit.release();
      }
    };

    res.on('finish', releaseOnce);
    res.on('close', releaseOnce);

    next();
  } catch (err) {
    req.removeListener('close', onClientDisconnect);
    if (err instanceof AdmissionAbortedError || err.code === 'ERR_UPLOAD_ADMISSION_ABORTED') {
      return res.status(499).json({
        success: false,
        code: 'ERR_UPLOAD_ADMISSION_ABORTED',
        message: 'Upload admission canceled by client.'
      });
    }
    ...
```

---

## 4. Forensic Invariant Analysis

### 4.1 In-Queue Client Disconnect ($O(1)$ Queue Reclamation)
- When a client closes the tab while waiting in `uploadAdmissionService.acquire()`:
  - `req.complete` is `false` (multipart payload stream has not even started).
  - `abortController.abort()` fires.
  - In `uploadAdmissionService.js:210-219`, `signal.addEventListener('abort')` invokes `node.abortListener()`.
  - The node is unlinked from the doubly linked list in $O(1)$, `queuedWaiters--`, `totalAborts++`, and rejected with `AdmissionAbortedError`.
  - `uploadAdmissionGate` catches the error and issues HTTP 499.
  - Zero queue slots are leaked or delayed until the 30-second timeout.

### 4.2 Normal Request Completion Protection
- When `acquire()` succeeds, `req.removeListener('close', onClientDisconnect)` is immediately executed before `next()`.
- Once the request enters Multer and the controller, the admission abort listener is detached and cannot fire.
- In Multer (`responseRoutes.js:333`), a separate disconnect check `if (!req.complete)` guards against partial stream truncated writes.
- In the controller, S3 operations are governed by attempt-scoped timeouts and journal ambiguity barriers.

### 4.3 Preservation of Storage Safety Invariants
- A client abort during active S3 upload **never** falsely marks remote S3 completion.
- If S3 upload is in flight when a disconnect occurs, the journal entry transitions to `AMBIGUOUS` with the 40-second quarantine preserved.
- Objects are never deleted locally based on client disconnects.

---

## 5. Verification Checklist

| Criterion | Implementation Check | Status |
| :--- | :--- | :--- |
| Disconnect during queue wait | Aborts in $O(1)$, frees queue slot | **VERIFIED** |
| Completed body safety | Guarded by `!req.complete` | **VERIFIED** |
| Post-admission listener cleanup | `req.removeListener('close', ...)` | **VERIFIED** |
| Response finish permit release | `res.on('finish', releaseOnce)` | **VERIFIED** |
| Response close permit release | `res.on('close', releaseOnce)` | **VERIFIED** |
| HTTP Status on Abort | 499 (Client Closed Request) | **VERIFIED** |
