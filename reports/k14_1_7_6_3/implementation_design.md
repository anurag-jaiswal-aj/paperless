# Implementation Design: Enforced Upload Admission Control

## Phase 2D.1K.14.1.7.6.3 — Enforced Upload Admission Control and Deployment Resource-Bound Remediation

### 1. Executive Summary & Problem Formulation
The K.14.1.7.6.2 independent audit established that Paperless streaming upload memory is bounded on a per-stream basis ($\approx 256\text{ KiB}$) and transport sockets to S3 are capped at 50 (`@smithy/node-http-handler` default `maxSockets = 50`).
However, without an explicit application-level admission control mechanism:
1. When concurrent upload requests $R > 50$, requests queue without bound in Node's `http.Agent.requests`.
2. Each queued request retains paused stream buffers ($\approx 216\text{ KiB}$) and 1 open file descriptor pre-admission.
3. Multer spools multipart files to temporary disk (`os.tmpdir()`) before the controller can acquire reservation or storage resources, creating a potential disk and memory exhaustion vector under burst traffic.
4. While background workers are strictly single-instance fenced (`INSTANCE_LEASE_SINGLETON_ID`), no admission ceiling bounds client HTTP upload requests.

This implementation introduces **`uploadAdmissionService`**, an explicit, finite, resource-bounded admission control service featuring:
- Finite active upload capacity ($P = 50$, aligned with S3 transport sockets).
- Finite FIFO waiting queue capacity ($Q = 100$, consuming $< 150\text{ KiB}$ total heap).
- Strict queue timeout ($15\text{s}$ default, configurable) with clean timer and listener teardown.
- Immediate fail-fast overload rejection (HTTP 429 `Retry-After: 5`) when $P + Q$ is saturated.
- Full `AbortSignal` cancellation support with $O(1)$ unlinking and zero waiter retention.
- Double-release immunity with atomic settlement tokens and zero underflow.
- Two-tier architectural enforcement:
  - **Tier 1 (Ingress Route Gate)**: Middleware in `responseRoutes.js` before `handleMultipartUpload`, preventing disk spooling for saturated requests.
  - **Tier 2 (Service Facade Protection)**: Transparent permit verification and acquisition in `StorageService.uploadFile`, ensuring direct callers cannot bypass admission.
  - **Controller Coupling**: Request-level permit adoption in `responseController.submitResponse` with deferred stream opening (`fs.createReadStream` only after admission).
  - **Quiescence Coupling**: Integration with `quiescenceGate.drainInFlight` to reject queued waiters with HTTP 503 and drain active uploads during shutdown.

---

### 2. Architectural Blueprint

```mermaid
flowchart TD
    subgraph ClientLayer["Incoming HTTP Client Requests"]
        Req[Client POST /api/responses/:formId]
    end

    subgraph RouteGate["Tier 1: Ingress Route Gate (responseRoutes.js)"]
        Gate{uploadAdmissionGate<br>Is multipart/form-data?}
        Gate -- No --> NextPass[Pass through to controller]
        Gate -- Yes --> TryAcquire[Acquire permit from uploadAdmissionService]
        
        TryAcquire -- Queue Full (>150) --> Rej429[HTTP 429 Too Many Requests<br>Retry-After: 5<br>NO DISK SPOOLING]
        TryAcquire -- Timeout (>15s) --> Rej504[HTTP 504 Gateway Timeout]
        TryAcquire -- Draining --> Rej503[HTTP 503 Service Unavailable<br>Retry-After: 15]
        TryAcquire -- Admitted (P <= 50) --> Multer[handleMultipartUpload<br>Spools max 50 concurrent to /tmp]
    end

    subgraph ControllerLayer["Controller Execution (responseController.js)"]
        Multer --> Submit[withMutationScope(submitResponse)]
        Submit --> CheckFiles{Has files to upload?}
        CheckFiles -- No --> ReleasePermitEarly[Release permit early<br>Proceed with text submission]
        CheckFiles -- Yes --> AcquireRes[SubmissionReservationManager.acquire()]
        AcquireRes --> DeferredStream[Deferred fs.createReadStream()<br>ONLY AFTER ADMISSION]
        DeferredStream --> CallStorage[storageService.uploadFile(..., { admissionPermit })]
    end

    subgraph ServiceLayer["Tier 2: Service Protection (StorageService.js)"]
        CallStorage --> CheckCallerPermit{Has valid caller permit?}
        CheckCallerPermit -- Yes --> ExecUpload[Execute streaming upload<br>HashingByteCounterTransform -> S3]
        CheckCallerPermit -- No (Direct Caller) --> TransientPermit[uploadAdmissionService.withPermit()]
        TransientPermit --> ExecUpload
    end

    subgraph ReleaseLayer["Permit Lifecycle Settlement"]
        Submit -- finally --> Settle[permit.release()<br>Idempotent, atomic settlement]
        Multer -- error/abort --> SettleEarly[res.on('finish'/'close')<br>Releases permit immediately]
    end
```

---

### 3. State Machine and Permit Lifecycle

```
[Arrival] 
   │
   ├─► Active < P ───────────────────────────► [ADMITTED] ──► [ACTIVE] ──► [RELEASED]
   │                                               ▲
   ├─► Active >= P AND Waiters < Q ──► [WAITING] ──┘ (FIFO Handoff)
   │                                      │
   │                                      ├─► Timeout ──────────► [ERR_UPLOAD_ADMISSION_TIMEOUT (504)]
   │                                      ├─► Client Abort ─────► [ERR_UPLOAD_ADMISSION_ABORTED (499)]
   │                                      └─► Server Draining ──► [ERR_UPLOAD_ADMISSION_DRAINING (503)]
   │
   └─► Active >= P AND Waiters >= Q ────────────────────────────► [ERR_UPLOAD_ADMISSION_QUEUE_FULL (429)]
```

---

### 4. Mathematical Resource Bounds

| Parameter | Symbol | Value | Enforcement Location |
|---|---|---|---|
| Max Active Upload Permits | $P$ | 50 | `uploadAdmissionService.maxActive` |
| Max Waiting Queue Size | $Q$ | 100 | `uploadAdmissionService.maxQueue` |
| S3 Transport Sockets | $M$ | 50 | `@smithy/node-http-handler` `maxSockets` |
| Open Source Streams (Waiters) | $F_{\text{wait}}$ | 0 | Deferred stream instantiation in controller |
| Open Source Streams (Active) | $F_{\text{active}}$ | $\le 1$ per admitted upload | Sequential file processing ($N_{\text{req}} = 1$) |
| Active Stream Buffer Memory | $B$ | $\le 256\text{ KiB}$ | `HashingByteCounterTransform` + Node stream buffer |
| Max Active Stream Heap | $M_{\text{stream}}$ | $P \times B \le 12.8\text{ MiB}$ | Bounded by $P = 50$ |
| Max Queued Request Heap | $M_{\text{queue}}$ | $Q \times 1.5\text{ KiB} \le 150\text{ KiB}$ | Doubly linked list queue nodes |
| Concurrent Multipart Parsers | $R$ | $\le 50$ | Ingress gate before Multer |
| Deployment Multiplier | $N$ | 1 | `INSTANCE_LEASE_SINGLETON_ID` singleton lease |

---

### 5. Implementation Roadmap
1. Create `server/src/services/uploadAdmissionService.js`:
   - Typed error classes (`AdmissionError`, `AdmissionQueueFullError`, `AdmissionTimeoutError`, etc.).
   - `WaiterNode` doubly linked list for $O(1)$ operations.
   - `UploadPermit` capability token with idempotent `release()`.
   - `UploadAdmissionService` class with `acquire()`, `withPermit()`, `_releasePermit()`, `drain()`, `reset()`, and `getDiagnostics()`.
2. Update `server/src/routes/responseRoutes.js`:
   - Export `uploadAdmissionGate` middleware.
   - Insert `uploadAdmissionGate` before `handleMultipartUpload`.
3. Update `server/src/controllers/responseController.js`:
   - Adopt `req.uploadPermit` or acquire local permit if files present.
   - Defer `fs.createReadStream` until upload loop.
   - Release permit early if `filesToUpload.length === 0`.
   - Release permit in `finally`.
   - Pass `admissionPermit` to `storageService.uploadFile`.
4. Update `server/src/services/StorageService.js`:
   - In `uploadFile`, inspect `options.admissionPermit`.
   - If missing, wrap in `uploadAdmissionService.withPermit()`.
5. Update `server/src/middleware/quiescenceGate.js`:
   - Integrate `uploadAdmissionService.drain()` in `drainInFlight()`.
6. Add comprehensive unit and integration test suite:
   - `server/src/services/uploadAdmissionService.test.js`.
