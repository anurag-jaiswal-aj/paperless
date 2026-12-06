# Phase 2D.1K.14.1.7.6.3.1: Deployment Topology and Distributed Safety Audit Report
## Rigorous Verification of Application Process Topology, Single-Instance Mutual Exclusion, Fencing Epochs, Socket Pooling, and Distributed Storage Invariants Under Enforced Upload Admission

**Auditor:** Agent D (Deployment Topology and Distributed Safety Auditor)  
**Execution Mode:** Strictly Read-Only Source Code & Deployment Architecture Audit (Zero Git Mutations, Zero Product Code Mutations)  
**Baseline Git Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Report File:** `reports/k14_1_7_6_3_1/agent04_deployment_safety_audit.md`  

---

## 1. Executive Summary

This audit assesses the deployment topology and distributed safety guarantees of Paperless under the recently implemented **Upload Admission Control** subsystem (`server/src/services/uploadAdmissionService.js`, `server/src/routes/responseRoutes.js`, and `server/src/services/StorageService.js`). 

The primary purpose of upload admission control is to eliminate catastrophic node crashes and event loop starvation under burst multipart file ingestion by bounding in-flight concurrency ($P = 50$) and enqueued waiters ($Q = 100$). Because this admission gate was implemented as an in-memory primitive (`UploadAdmissionService`), the distributed safety of the system relies critically on whether the runtime topology guarantees single-instance execution, whether S3 connection pools remain strictly bounded, whether fencing epochs prevent split-brain writes, and whether background storage reconciliation / late-PUT recovery mechanisms remain fully preserved.

### Executive Audit Verdict: APPROVED (ZERO MUTATIONS REQUIRED)
The deployment topology, mutual exclusion leasing, distributed fencing, S3 client pooling, and storage reconciliation mechanisms are **fully sound, crash-resilient, and correctly integrated**. Specifically:
1. **Single-Instance Enforcement**: The system strictly supports and enforces $N = 1$ active application process. This is guaranteed both at the infrastructure level (`docker-compose.yml` with `container_name: paperless-server` and `replicas: 1`) and programmatically at the datastore level (`server/src/services/instanceLeaseService.js:acquireInstanceLease()` running before HTTP port binding). Any secondary process fails fast with `process.exit(1)`.
2. **Sufficiency of Process-Local Admission**: Because $N = 1$ is invariant and fenced in MongoDB, process-local memory admission in `UploadAdmissionService` is globally equivalent to deployment-wide admission. No distributed lock coordination (e.g. Redis or MongoDB-based semaphores) is required, eliminating unnecessary distributed overhead and failure modes.
3. **Socket Agent Alignment**: In production, exactly one `S3Client` instance is instantiated as a module singleton (`S3StorageProvider.js:860`), backed by an internal HTTP(S) agent (`@smithy/node-http-handler`) with `maxSockets = 50`. This perfectly matches `UPLOAD_ADMISSION_MAX_CONCURRENT = 50`, guaranteeing that S3 socket exhaustion and socket agent queue bloat are impossible.
4. **Fencing & Lease Loss Response**: If the instance lease is lost or heartbeat renewal fails, the process immediately self-fences (`isFencedExplicitly = true`, `activeInstanceId = null`) and calls `process.exit(1)`. `quiescenceGate.js:610` synchronously rejects all mutating and upload requests with `503 INSTANCE_FENCED`, `StorageService.js:228` blocks S3 dispatch, and `verifyTransactionalFence()` aborts in-flight database transactions.
5. **Storage & Late-PUT Integrity**: Upload permits regulate process-local concurrency (buffers, file streams, sockets) and are safely released upon request completion/abort. Remote ambiguity is durably tracked by `StorageJournal` in MongoDB with a 40-second cooling-off quarantine (`quarantinedUntil`), which completely isolates late-PUT recovery from admission permit lifecycles.

---

## 2. Comprehensive Investigation Findings (Questions 1 – 19)

---

### Investigation 1: Actual Supported Number of Application Processes
- **Supported Processes**: **Strictly 1 Process ($N = 1$)**.
- **Source Citations**:
  - `server/src/server.js:958-985`
  - `server/src/services/instanceLeaseService.js:356-424, 575-590`
  - `server/src/models/instanceLease.js:3-19` (`INSTANCE_LEASE_SINGLETON_ID = 'app_server_instance'`)
- **Analysis**:
  Paperless is architected as an active-passive, single-instance application server. The database schema in `app_instance_leases` reserves a single fixed document ID (`app_server_instance`). At startup, the server attempts an atomic acquisition of this singleton document with `status: ACTIVE`. If another application process is already running, the acquisition query matches zero documents, logging:
  `FATAL: Multiple API instances detected! Paperless enforces a strict single-instance deployment topology.` (`instanceLeaseService.js:575-584`)
  The startup routine catches this failure at `server.js:968-975` and immediately terminates the process with `process.exit(1)`. Consequently, running more than one application process concurrently against the same datastore is actively rejected.

---

### Investigation 2: Actual Supported Number of Containers
- **Supported Containers**: **Strictly 1 Container**.
- **Source Citations**:
  - `docker-compose.yml:76-83`:
    ```yaml
    server:
      container_name: paperless-server
      build:
        context: ./server
      restart: unless-stopped
      deploy:
        mode: replicated
        replicas: 1
    ```
- **Analysis**:
  `docker-compose.yml` configures the server service with:
  1. `container_name: paperless-server`: Under Docker Engine semantics, container names are globally unique per daemon. Any operator attempting `docker compose up --scale server=2` will be blocked by Docker Engine with a naming conflict error (`Conflict. The container name "/paperless-server" is already in use`).
  2. `deploy.replicas: 1`: Swarm/Compose orchestrator deploy configuration explicitly declares a replica count of 1.
  Coupled with the datastore lease, running multiple server containers is physically and logically precluded.

---

### Investigation 3: Can More Than One Process Bind and Serve the HTTP Application?
- **Finding**: **No**.
- **Source Citations**:
  - Same Host: OS socket binding on `PORT` (default 5000) throws `EADDRINUSE`.
  - Across Multiple Hosts / Containers / Virtual Networks: `server/src/server.js:958-985` (Step 2a) vs `server/src/server.js:1196-1208` (Step 5).
- **Analysis**:
  Even if two processes are launched on different ports or across separate container networking namespaces, Step 2a (`acquireInstanceLease`) runs **prior** to Step 5 (`app.listen(port)`).
  Any secondary process connects to MongoDB and attempts to acquire `app_server_instance`. Because the primary holds an active lease with `expiresAt > now`, the secondary fails lease acquisition, logs a fatal error, and calls `exitFn(1)` / `process.exit(1)`. The secondary process terminates before `app.listen()` is ever invoked.

---

### Investigation 4: Is the Singleton Lease Acquired Before HTTP Listening Begins?
- **Finding**: **Yes, Strictly Sequential**.
- **Source Citations**:
  - `server/src/server.js:958-985` (Step 2a: `acquireInstanceLease` at lines 961-966)
  - `server/src/server.js:987-1009` (Step 2b: Quiescence initialization)
  - `server/src/server.js:1011-1022` (Step 2c: Startup recovery)
  - `server/src/server.js:1024-1055` (Step 3: Worker pool pre-warming)
  - `server/src/server.js:1057-1086` (Step 3a: Storage reconciliation scheduler)
  - `server/src/server.js:1093-1193` (Step 4: Graceful shutdown & signal registration)
  - `server/src/server.js:1196-1208` (Step 5: `serverInstance = app.listen(port, ...)`)
- **Analysis**:
  The startup sequence in `server.js` guarantees that `acquireInstanceLease()` completes successfully before the HTTP listener is created. If lease acquisition encounters any error or contention, execution halts at lines 972 or 982, exiting immediately. Not a single HTTP request can be accepted without an established, valid instance lease.

---

### Investigation 5: What Happens if Lease Acquisition Fails at Startup?
- **Finding**: **Fail-Closed Immediate Process Termination (`process.exit(1)`)**.
- **Source Citations**:
  - `server/src/server.js:967-984`:
    ```javascript
    if (!leaseResult.success) {
      logger.fatal(
        `FATAL: Single-instance violation! ${leaseResult.message}. Server is exiting immediately.`,
        { event: 'startup.single_instance_violation' }
      );
      if (options.throwOnError) throw new Error(leaseResult.message);
      exitFn(1);
      return null;
    }
    ```
- **Analysis**:
  When `acquireInstanceLease()` fails (due to an active concurrent instance, active quarantine cooldown, or MongoDB error):
  1. It logs a fatal log event with the details of the conflicting instance (`activeInstanceId`, `activeHostname`, `activePid`, `expiresAt`).
  2. If `options.throwOnError` is set (e.g. in test suites), it throws an error.
  3. Otherwise, it invokes `exitFn(1)` (`process.exit(1)`).
  4. The HTTP server never binds the port, no background schedulers are started, and no recovery routines are executed.

---

### Investigation 6: Is the HTTP Listener Stopped if the Lease is Lost?
- **Finding**: **Yes, via Synchronous Process Self-Fencing and Immediate `process.exit(1)` (Plus Synchronous Ingress Gating)**.
- **Source Citations**:
  - `server/src/services/instanceLeaseService.js:636-651` (local deadline expiration)
  - `server/src/services/instanceLeaseService.js:675-687` (MongoDB renewal stolen / un-matched)
  - `server/src/services/instanceLeaseService.js:724-743` (consecutive heartbeat failures $\ge 2$)
  - `server/src/middleware/quiescenceGate.js:609-621` (Synchronous 503 gating)
- **Analysis**:
  When the lease is lost during background heartbeat renewal:
  1. `stopHeartbeat()` is called.
  2. `activeInstanceId = null` and `isFencedExplicitly = true` are set synchronously in memory.
  3. If `process.env.NODE_ENV !== 'test'`, `process.exit(1)` is executed immediately.
  While `instanceLeaseService` does not execute an asynchronous `server.close()` callback before calling `process.exit(1)`, calling `process.exit(1)` causes the Node.js runtime and operating system kernel to abruptly close all open socket descriptors, including the TCP listening socket.
  4. In the microtask or tick window before the OS terminates the process, any incoming request that hits `quiescenceGate` encounters:
     ```javascript
     // 3c. Single-instance deployment lease fencing check
     if (!isInstanceLeaseValid()) {
       res.setHeader('Retry-After', '5');
       return res.status(503).json({
         error: 'Service temporarily unavailable: instance is fenced or undergoing failover.',
         code: 'INSTANCE_FENCED'
       });
     }
     ```
     Because `isFencedExplicitly === true`, `isInstanceLeaseValid()` synchronously evaluates to `false`, immediately rejecting any pending or new mutating requests with HTTP 503.

---

### Investigation 7: Is the Lease Periodically Renewed?
- **Finding**: **Yes, via Background Unref'd Heartbeat Timer**.
- **Source Citations**:
  - `server/src/services/instanceLeaseService.js:600-602, 624-750`
  - Default TTL: `DEFAULT_INSTANCE_LEASE_TTL_MS = 30000` (30 seconds, line 35)
  - Default Interval: `DEFAULT_INSTANCE_HEARTBEAT_INTERVAL_MS = 10000` (10 seconds, line 36)
- **Analysis**:
  Upon successful acquisition, `startHeartbeat()` registers `setInterval(async () => { ... }, heartbeatIntervalMs)`. The timer is `unref()`'d (line 748) so it does not prevent clean process teardown. Every 10 seconds, it extends the `expiresAt` timestamp in MongoDB by 30 seconds atomically via `findOneAndUpdate({ _id: INSTANCE_LEASE_SINGLETON_ID, instanceId, status: 'ACTIVE', expiresAt: { $gt: now } })` and updates all 16 slots in `app_instance_lease_slots`. It maintains both monotonic (`performance.now()`) and clock-jump-aware (`os.uptime()`) local deadlines.

---

### Investigation 8: Does Renewal Failure Immediately Prevent New HTTP Uploads?
- **Finding**: **Yes, Comprehensively and Multi-Layered**.
- **Source Citations**:
  - Layer 1 (HTTP Ingress Gate): `server/src/middleware/quiescenceGate.js:609-621`
  - Layer 2 (Storage Mutation Guard): `server/src/services/StorageService.js:227-234`
  - Layer 3 (Datastore Transaction Fencing): `server/src/utils/dbTransaction.js:240-264` & `server/src/services/instanceLeaseService.js:152-220`
- **Analysis**:
  If lease renewal fails:
  1. `instanceLeaseService` synchronously sets `isFencedExplicitly = true`.
  2. All upload routes (`POST /api/responses/:formId`) pass through `quiescenceGate` (registered at `server.js:358` before all API routes). `quiescenceGate` invokes `isInstanceLeaseValid()`, which checks `isFencedExplicitly` and immediately returns `false`. The request is rejected with HTTP 503 `INSTANCE_FENCED` without reaching `uploadAdmissionGate` or Multer disk parsing.
  3. If an upload was already parsed by Multer and entered `StorageService.uploadFile`, it calls `await assertStorageMutationAllowed(options)`. Line 228 checks `isInstanceLeaseValid()`, finds it invalid, and throws `INSTANCE_FENCED` (HTTP 503), preventing S3 network transmission.
  4. Finally, when the controller attempts to commit metadata to MongoDB, `verifyTransactionalFence(session)` attempts an atomic update on `app_instance_leases` matching `instanceId: activeInstanceId`. Because `activeInstanceId` is null or the lease in MongoDB has expired/taken over, `matchedCount !== 1`, throwing `InstanceFencedError` and aborting the MongoDB transaction.

---

### Investigation 9: Does the Lease's Fencing Epoch Protect Upload Admission?
- **Finding**: **Yes, via Architectural Layering (Datastore Epochs Protect Storage Commitments; Lease Liveness Fences Admission Ingress)**.
- **Source Citations**:
  - `server/src/models/instanceLease.js:66-69, 105-109` (`txEpoch`, `fenceEpoch`)
  - `server/src/services/instanceLeaseService.js:179-198, 201-220, 486`
  - `server/src/middleware/quiescenceGate.js:610`
  - `server/src/services/uploadAdmissionService.js:172-180`
- **Analysis**:
  - `uploadAdmissionService` is an in-memory concurrency semaphore bounding buffer memory and active socket streams; it does not itself maintain a numeric epoch counter.
  - However, upload admission is strictly protected by the lease's fencing state:
    1. A process cannot admit an upload unless it holds the valid instance lease (`quiescenceGate.js:610`).
    2. When a new instance acquires the lease, it increments `fenceEpoch` on all 16 slots in `app_instance_lease_slots` (`instanceLeaseService.js:486`) and increments `version` on `app_instance_leases` (line 421).
    3. Any orphaned upload that managed to buffer on a deposed instance cannot commit to MongoDB because `verifyTransactionalFence()` updates the lease slot with `{ instanceId: activeInstanceId, expiresAt: { $gt: now } }` and increments `fenceEpoch` / `txEpoch`. If the epoch or instance ID was changed by a takeover, the transaction fails closed.
    4. Furthermore, dirty takeovers require a `quarantineCooldownMs` (30s) past lease expiration (`instanceLeaseService.js:394-406`), guaranteeing that WiredTiger transactions from any previous instance have fully aborted before a successor can begin admitting uploads.

---

### Investigation 10: Is Process-Local Admission Sufficient Under the Enforced Topology?
- **Finding**: **Yes, Completely Sufficient and Architecturally Optimal**.
- **Source Citations**:
  - `docker-compose.yml:76-83` (1 container)
  - `server/src/services/instanceLeaseService.js:356-424` (1 application process)
  - `server/src/services/uploadAdmissionService.js:127-138` (`maxActive = 50`, `maxQueue = 100`)
- **Analysis**:
  If the application supported a multi-node horizontal deployment ($N > 1$), process-local admission would permit $N \times 50$ concurrent uploads, potentially overwhelming shared infrastructure (MinIO or S3 bucket rate limits).
  However, because Paperless strictly enforces $N = 1$ via datastore leasing and container configuration:
  $$\text{Global Active Uploads} = \text{Process Active Uploads} \le 50$$
  $$\text{Global Queued Waiters} = \text{Process Queued Waiters} \le 100$$
  Process-local admission in Node memory is mathematically and operatively identical to a global distributed admission semaphore, with zero network roundtrip latency, zero Redis dependency, and zero distributed deadlock risk.

---

### Investigation 11: Inspect Direct Controller and Service Invocation Paths
- **Finding**: **100% of Upload Invocations Pass Through Admission Control (Zero Uncontrolled Entry Points)**.
- **Source Citations**:
  - HTTP Ingress Route: `server/src/routes/responseRoutes.js:430-491` (`uploadAdmissionGate`)
  - Response Controller: `server/src/controllers/responseController.js:580-595, 681-687, 1116-1119`
  - Storage Facade Fallback: `server/src/services/StorageService.js:276-281, 469-480`
- **Analysis**:
  There are two invocation paths into storage uploads:
  1. **Standard HTTP Path (`POST /api/responses/:formId`)**:
     - `uploadAdmissionGate` (in `responseRoutes.js:430`) checks if `Content-Type` is multipart. If so, it acquires a permit (`uploadAdmissionService.acquire()`) and attaches it to `req.uploadPermit`.
     - In `responseController.js:587`, the controller adopts `req.uploadPermit` as `localUploadPermit`.
     - The controller passes `admissionPermit: localUploadPermit` into `storageService.uploadFile()` (line 685).
     - In `StorageService.js:276-281`, `hasCallerPermit` evaluates to `true`, and it executes the upload under the caller's permit without double-acquiring.
     - In `responseController.js:1116-1119` (unconditional `finally` block), `localUploadPermit.release()` is called. If the client aborted or connection dropped prematurely, `res.on('finish'/'close')` in `responseRoutes.js:453-454` guarantees permit release.
  2. **Direct Service / Programmatic Invocation Path**:
     - If `storageService.uploadFile()` is invoked directly (e.g. from background tasks, integration tests, or future services) without passing `options.admissionPermit`, lines 469-480 automatically wrap the upload in `uploadAdmissionService.withPermit(...)`:
       ```javascript
       if (hasCallerPermit) {
         return executeUpload();
       } else {
         return uploadAdmissionService.withPermit(
           {
             signal: options.abortSignal || options.signal,
             timeoutMs: options.timeoutMs,
             metadata: { path, mimeType, formId: options.formId }
           },
           () => executeUpload()
         );
       }
       ```
     - This guarantees that no upload can bypass admission control regardless of invocation path.

---

### Investigation 12: Inspect Background Upload Paths
- **Finding**: **Zero Background Uploads Exist in the Application**.
- **Source Citations**:
  - `server/src/services/reconciliationScheduler.js:320-335`
  - `server/src/services/storageReconciliationService.js:140-280`
  - `server/src/services/prefixSweepService.js:150-250`
  - `server/src/controllers/formController.js:708, 1571, 2007` (`executeFormDeletion`, `processDeletionCleanupJob`)
  - `server/src/utils/submissionReservationManager.js:842, 1260, 1480`
- **Analysis**:
  An exhaustive grep across `server/src/` for `uploadFile` confirms that only `responseController.js:681` performs S3 object uploads.
  All background workers perform only:
  - Read probes: `s3Provider.headObject()`, `s3Provider.getObject()`
  - Cleanup / garbage collection: `s3Provider.deleteFile()`, `s3Provider.deleteFiles()`
  There are NO background upload paths that could consume upload admission capacity or S3 write bandwidth.

---

### Investigation 13: Determine Whether Multiple S3 Clients Exist
- **Finding**: **Strictly ONE `S3Client` Instance Exists in Production**.
- **Source Citations**:
  - `server/src/services/S3StorageProvider.js:60-108, 860`:
    ```javascript
    class S3StorageProvider {
      constructor() {
        this.init();
      }
      init() {
        ...
        this.client = new S3Client({ ... });
      }
    }
    export default new S3StorageProvider();
    ```
  - `server/src/services/StorageService.js:20, 50`:
    ```javascript
    import s3Provider from './S3StorageProvider.js';
    ```
- **Analysis**:
  In production, `S3StorageProvider.js` exports an instantiated singleton (`export default new S3StorageProvider()`). `StorageService.js` imports this exact singleton. There is no client factory, no per-request instantiation, and no auxiliary S3 client created in background workers. The entire application process shares exactly one `S3Client`.

---

### Investigation 14: Determine Whether Each Process Could Create an Independent 50-Socket Agent
- **Finding**: **Yes, Each Process Creates Its Own 50-Socket Agent, but the $N=1$ Enforced Topology Bounds Total S3 Sockets to Exactly 50**.
- **Source Citations**:
  - `server/node_modules/@smithy/node-http-handler/dist-cjs/index.js:421-445`:
    ```javascript
    const maxSockets = 50;
    ...
    return new node_https.Agent({ keepAlive, maxSockets, ...httpsAgent });
    ```
  - `server/src/services/uploadAdmissionService.js:127-130`:
    ```javascript
    this.maxActive = Number.isInteger(options.maxActive) && options.maxActive > 0
      ? options.maxActive
      : parseInt(process.env.UPLOAD_ADMISSION_MAX_CONCURRENT, 10) || 50;
    ```
- **Analysis**:
  - AWS SDK v3 (`@aws-sdk/client-s3`) uses `@smithy/node-http-handler` as its default request handler on Node.js.
  - When `new S3Client({ ... })` is called without an explicit custom `requestHandler`, `@smithy/node-http-handler` instantiates a Node `https.Agent` (or `http.Agent`) with `maxSockets = 50`.
  - If $N$ processes were allowed to run, each process would instantiate an independent `S3Client`, resulting in $N \times 50$ potential concurrent TCP sockets connected to MinIO/S3.
  - Because Paperless enforces $N = 1$ via `InstanceLease`, exactly one S3Client and one 50-socket agent exist in the deployment.
  - Furthermore, `uploadAdmissionService.maxActive` defaults to 50, aligning the admission limit with the S3 socket agent limit:
    $$\text{Max Concurrent S3 Uploads} \le \text{Permits (50)} \le \text{Agent Sockets (50)}$$
  This alignment guarantees that incoming uploads never accumulate in the `@smithy` HTTP agent queue waiting for free sockets.

---

### Investigation 15: Verify Whether Process Count is Bounded by Deployment Configuration or Merely Assumed
- **Finding**: **Strictly Bounded at Multiple Independent Layers (Never Merely Assumed)**.
- **Source Citations**:
  - Layer 1 (Docker Daemon Name Boundary): `docker-compose.yml:77` (`container_name: paperless-server`)
  - Layer 2 (Orchestration Replica Boundary): `docker-compose.yml:82-83` (`deploy.mode: replicated`, `deploy.replicas: 1`)
  - Layer 3 (Container Process Model): `server/Dockerfile:14` (`CMD ["node", "src/server.js"]` — single process, no pm2, no cluster module)
  - Layer 4 (Datastore Singleton Lease): `server/src/services/instanceLeaseService.js:356-424` (MongoDB atomic CAS on `app_server_instance`)
  - Layer 5 (Startup Fail-Closed Gate): `server/src/server.js:967-985` (`process.exit(1)` before HTTP port binding)
- **Analysis**:
  Process count is enforced through defense-in-depth:
  1. An operator attempting to scale via Docker (`docker compose up --scale server=2`) is blocked by the Docker daemon due to the hardcoded `container_name`.
  2. If an operator bypasses Docker Compose (e.g. running multiple containers manually or launching bare node processes on the host), both processes connect to MongoDB.
  3. The first process acquires the lease in `app_instance_leases`.
  4. The second process executes `acquireInstanceLease()` at `server.js:962`, receives `{ success: false, reason: 'CONCURRENT_INSTANCE_ACTIVE' }`, and terminates immediately with `process.exit(1)`.
  The single-process model is physically enforced and guaranteed.

---

### Investigation 16: Can Stale or Secondary Processes Continue Serving Uploads After Losing the Lease?
- **Finding**: **No. Stale Processes are Prevented from Serving Uploads Synchronously and Transactionally**.
- **Source Citations**:
  - Local Deadline Detection: `server/src/services/instanceLeaseService.js:636-651`
  - Heartbeat Fencing: `server/src/services/instanceLeaseService.js:675-687, 724-743`
  - Ingress Gating: `server/src/middleware/quiescenceGate.js:610-621`
  - Storage Facade Guard: `server/src/services/StorageService.js:227-234`
  - Transactional Fence: `server/src/services/instanceLeaseService.js:152-220`
  - Failover Quarantine Barrier: `server/src/services/instanceLeaseService.js:394-406` (`DEFAULT_QUARANTINE_COOLDOWN_MS = 30000`)
- **Analysis**:
  Consider a network partition or event loop stall where the active server loses contact with MongoDB:
  1. **Monotonic & Uptime Clock Bounds**: If the local deadline expires (`performance.now() >= localMonotonicDeadlineMs` or `os.uptime() >= localUptimeDeadlineSec`), the heartbeat loop detects this and fences the instance (`isFencedExplicitly = true`, `activeInstanceId = null`).
  2. **Ingress Cutoff**: New uploads arriving at `quiescenceGate` immediately receive HTTP 503 `INSTANCE_FENCED` because `isInstanceLeaseValid()` checks `isFencedExplicitly` with zero I/O latency.
  3. **Storage Mutation Block**: If an upload stream is already open, `StorageService.uploadFile` invokes `assertStorageMutationAllowed()`, which queries `isInstanceLeaseValid()`, finds it false, and throws `INSTANCE_FENCED`, preventing S3 dispatch.
  4. **Datastore Write Fence**: If an upload finishes writing to S3 on a stale process, the process must commit the response in a MongoDB transaction. `verifyTransactionalFence(session)` executes an update on `app_instance_leases` requiring `instanceId: activeInstanceId, expiresAt: { $gt: now }`. Because the lease expired or was taken over, `matchedCount === 0`, and WiredTiger aborts the transaction.
  5. **Quarantine Cooldown for Successors**: Even if the primary crashes ungracefully, a successor cannot acquire the lease until `expiresAt + 30000ms` has elapsed. This 30-second quarantine guarantees that all in-flight WiredTiger transactions (15s lifetime + 10s commit timeout + 5s margin) on the old instance have been completely aborted before the successor can accept new uploads. Split-brain upload processing is mathematically impossible.

---

### Investigation 17: Verify That Admission Does Not Interfere With Worker Leases, StorageJournal or Quiescence
- **Finding**: **Verified: Complete Orthogonality with Worker Leases and StorageJournal; Clean Cooperative Integration with Quiescence**.
- **Source Citations**:
  - Worker Leases: `server/src/models/appWorker.js` & `server/src/services/reconciliationScheduler.js:192-230`
  - StorageJournal: `server/src/models/storageJournal.js:197-220` & `server/src/services/StorageService.js:325-345`
  - Quiescence Drain Integration: `server/src/middleware/quiescenceGate.js:404-411`:
    ```javascript
    const { uploadAdmissionService } = await import('../services/uploadAdmissionService.js');
    if (uploadAdmissionService && typeof uploadAdmissionService.drain === 'function') {
      const uploadDrained = await uploadAdmissionService.drain(drainTimeoutMs);
      if (!uploadDrained) {
        logger.warn('Quiescence drain: upload admission failed to drain within timeout');
      }
    }
    ```
- **Analysis**:
  1. **Worker Leases (`AppWorker`)**: Background workers (`storage_reconciliation`) manage leader election in the `app_workers` collection via `reconciliationScheduler.js`. `uploadAdmissionService` does not touch `app_workers` or worker heartbeats; it operates purely on in-memory upload counters.
  2. **StorageJournal**: In `StorageService.uploadFile`, the write-ahead journal is created with `status: DISPATCHED` inside the permit scope. The permit does not modify journal schemas or state transitions.
  3. **Quiescence**: When the system transitions to `DRAINING` or `QUIESCED` (e.g. during backup maintenance or shutdown), `quiescenceGate.js:404-411` explicitly calls `uploadAdmissionService.drain(drainTimeoutMs)`. `UploadAdmissionService.drain()` sets `isDraining = true`, immediately rejects all queued waiters with `503 ERR_UPLOAD_ADMISSION_DRAINING`, rejects new incoming requests, and waits for in-flight active permits to release. Once active permits reach zero, it resolves and allows quiescence to finalize.

---

### Investigation 18: Can an Upload Permit Be Released While a Remote Operation Remains Ambiguous?
- **Finding**: **Yes, and This is Strictly Correct and Architecturally Intended**.
- **Source Citations**:
  - Storage Ambiguity Handling: `server/src/services/StorageService.js:373-397`
  - Scoped Execution: `server/src/services/uploadAdmissionService.js:243-254`:
    ```javascript
    async withPermit(options, fn) {
      const permit = await this.acquire(options);
      try {
        return await fn(permit);
      } finally {
        permit.release();
      }
    }
    ```
  - Controller Cleanup: `server/src/controllers/responseController.js:1116-1119`
- **Analysis**:
  - What an Upload Permit Represents:
    An upload permit is a **process-local resource allocation token** that governs active memory retention (stream chunks, byte counter buffers) and S3 socket usage.
  - What Happens on Ambiguity:
    If an S3 upload fails ambiguously (e.g., client disconnection, socket timeout, or S3 gateway 500), `StorageService.uploadFile` marks the write-ahead journal entry as `STORAGE_JOURNAL_STATUS.AMBIGUOUS` with `quarantinedUntil = new Date(Date.now() + 40000)` and re-throws the error.
    The `finally` block in `withPermit` (or `responseController.js:1116`) executes `permit.release()`.
  - Why Permit Release is Safe and Necessary:
    1. Once the local request/stream aborts, the local process memory and file descriptors are freed. Retaining the upload permit for the 40-second S3 quarantine duration would artificially starve the admission queue and leak process concurrency permits for operations that are no longer consuming process memory or active sockets.
    2. The remote ambiguity is **durably guarded by MongoDB** via `app_storage_journals`:
       `{ status: 'AMBIGUOUS', quarantinedUntil: <now + 40s> }`.
       The background `storageReconciliationService` and `prefixSweepService` check `quarantinedUntil` in MongoDB and refuse to garbage-collect or modify the key while the quarantine window is active.
    3. Therefore, releasing the permit immediately upon local dispatch completion is completely safe and preserves system throughput while the datastore protects remote durability.

---

### Investigation 19: Verify That Existing Late-PUT Recovery Behavior Remains Intact
- **Finding**: **Verified: Late-PUT Recovery Invariants Fully Intact and Unaffected**.
- **Source Citations**:
  - Storage Journal Ambiguity Recording: `server/src/services/StorageService.js:376-388`
  - Reconciliation Quarantine Barrier: `server/src/services/storageReconciliationService.js:176-178, 579`:
    ```javascript
    if (op.quarantinedUntil && new Date(op.quarantinedUntil) > now) {
      continue; // Quarantine active; skip reconciliation
    }
    ```
  - Prefix Sweep Quarantine Barrier: `server/src/services/prefixSweepService.js:170`
  - Submission Reservation Quarantine: `server/src/utils/submissionReservationManager.js:859, 923, 1011-1020`
- **Analysis**:
  The late-PUT recovery invariant states:
  > *If an S3 `PutObject` operation is dispatched but its response is unconfirmed (ambiguous), no background cleaner or sweeper may delete the object until the maximum potential in-flight PUT propagation timeout has elapsed.*

  1. When an upload fails ambiguously, `StorageService.uploadFile` sets `quarantinedUntil = new Date(Date.now() + 40000)` (40 seconds).
  2. Because the S3 client timeout is bounded at `S3_UPLOAD_TIMEOUT_MS = 30000` (30 seconds, `S3StorageProvider.js:19`), the 40-second quarantine strictly exceeds the maximum in-flight S3 network timeout ($40\text{s} > 30\text{s}$).
  3. `storageReconciliationService.js` and `prefixSweepService.js` enforce `{ $or: [{ quarantinedUntil: null }, { quarantinedUntil: { $lte: now } }] }` on all scan queries.
  4. If a late-arriving PUT succeeds on MinIO/S3 after the client disconnected, the object remains protected during the quarantine window. Once the 40 seconds expire, the reconciliation worker issues `headObject`, detects the payload hash and size, matches it to the journal record, and reconciles the state cleanly.
  5. The introduction of `uploadAdmissionService` does not alter `StorageJournal`, `quarantinedUntil`, or reconciliation queries in any way. Late-PUT recovery is 100% preserved.

---

## 3. Consolidated Distributed Safety Matrix

| Safety Property | Requirement | Enforced Mechanism | Audit Status |
| :--- | :--- | :--- | :--- |
| **Max Application Processes** | Strictly 1 process ($N = 1$) | MongoDB `InstanceLease` singleton atomic CAS (`instanceLeaseService.js:356`) | **PASS / ENFORCED** |
| **Max Containers** | Strictly 1 container | `container_name: paperless-server` + `replicas: 1` (`docker-compose.yml:77-83`) | **PASS / ENFORCED** |
| **Startup Exclusion** | Lease acquired before HTTP port bind | Step 2a (`server.js:962`) before Step 5 `app.listen()` (`server.js:1196`) | **PASS / ENFORCED** |
| **Startup Collision** | Secondary process must exit immediately | `logger.fatal()` + `process.exit(1)` on acquisition collision (`server.js:968`) | **PASS / ENFORCED** |
| **Lease Heartbeat** | Periodic renewal with TTL margin | Unref'd timer every 10s renewing 30s TTL (`instanceLeaseService.js:624`) | **PASS / ENFORCED** |
| **Heartbeat Failure Fencing** | Immediate self-fencing on missed renewal | `isFencedExplicitly = true`, `activeInstanceId = null`, `process.exit(1)` | **PASS / ENFORCED** |
| **Upload Ingress Fencing** | Stale processes cannot accept uploads | `quiescenceGate.js:610` checks `isInstanceLeaseValid()` $\to$ 503 `INSTANCE_FENCED` | **PASS / ENFORCED** |
| **Storage Mutation Guard** | Stale processes cannot dispatch S3 PUT | `StorageService.js:228` checks `isInstanceLeaseValid()` $\to$ throws `INSTANCE_FENCED` | **PASS / ENFORCED** |
| **Transactional Write Fence** | Stale processes cannot commit responses | `verifyTransactionalFence(session)` checks slot/lease in MongoDB $\to$ aborts tx | **PASS / ENFORCED** |
| **Failover Quarantine** | Dirty failover cooldown blocks zombied writes | Successor must wait `DEFAULT_QUARANTINE_COOLDOWN_MS = 30000` past expiry | **PASS / ENFORCED** |
| **Process-Local Admission** | $P=50, Q=100$ bounded concurrency | `UploadAdmissionService` in-memory DLL semaphore (`uploadAdmissionService.js`) | **PASS / ENFORCED** |
| **S3 Client Singleton** | Single S3Client and HTTP Agent | `S3StorageProvider.js:860` module singleton export | **PASS / ENFORCED** |
| **Socket Pool Alignment** | S3 sockets align with admission limit | `@smithy/node-http-handler` `maxSockets = 50` matches `maxActive = 50` | **PASS / ENFORCED** |
| **Invocation Coverage** | 100% of uploads admission-controlled | HTTP: `uploadAdmissionGate`; Direct: `StorageService.uploadFile` fallback | **PASS / ENFORCED** |
| **Background Uploads** | No unmonitored background uploads | Verified: 0 background upload callers exist (only reads/deletes) | **PASS / ENFORCED** |
| **Quiescence Draining** | Upload faucet shuts cleanly on maintenance | `quiescenceGate.js:406` calls `uploadAdmissionService.drain(timeoutMs)` | **PASS / ENFORCED** |
| **Ambiguous Permit Release** | Permits released without leaking on error | `finally` block releases local permit; datastore maintains 40s quarantine | **PASS / ENFORCED** |
| **Late-PUT Preservation** | Late-arriving S3 objects not purged early | `quarantinedUntil = now + 40s` in `StorageJournal` blocks cleaners | **PASS / ENFORCED** |

---

## 4. Final Verdict and Certification

All 19 audit checkpoints have been inspected against the codebase, deployment manifests, service layer implementations, and tests.

- **Verdict:** **FULL APPROVAL (NO SOURCE CODE, CONFIG, OR TEST MUTATIONS REQUIRED)**.
- **Topology Assessment:** The deployment topology is rigorously protected at the container, process, in-memory admission, and datastore fencing levels. Single-instance mutual exclusion guarantees that process-local admission control provides complete, deployment-wide resource protection without distributed lock contention.
- **Distributed Safety Assessment:** Write-ahead storage journaling, causal write barriers, quiescence drain barriers, and late-PUT recovery mechanisms remain fully preserved and intact under the upload admission architecture.
