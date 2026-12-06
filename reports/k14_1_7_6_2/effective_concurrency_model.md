# Phase 2D.1K.14.1.7.6.2: Deliverable 07 — Effective Concurrency Model

## 1. Concurrency Breakdown Across Layers

The audit established that Paperless does not possess a unified global upload admission semaphore, but rather operates with layered concurrency constraints:

| Concurrency Dimension | Actual Limit / Constraint | Governing Mechanism & Source Location |
|:---|:---|:---|
| **Max Simultaneous HTTP Ingress** | Unbounded by application logic | Node.js HTTP event loop / OS file descriptor limit (`ulimit -n`). |
| **Max Admitted Upload Operations** | Unbounded | No admission queue in Express or Multer; `quiescenceGate` observes count but does not throttle. |
| **Max Open Source Streams per Request** | **1** (Strictly Sequential) | `responseController.js:634` (`for (const item of filesToUpload)`). |
| **Max Active S3 HTTP Sockets per Process** | **50** | `@smithy/node-http-handler` default `maxSockets = 50` on `NodeHttpHandler` agent. |
| **Max Pending S3 Upload Requests** | Unbounded in memory | Node.js core `http.Agent.requests` queue. Bounded only by `S3_UPLOAD_TIMEOUT_MS = 30000ms`. |
| **Max Active Uploads Across Deployment** | **50** on-the-wire | **Deployment Multiplier = 1**. Enforced by `instanceLeaseService.js` singleton lease (`INSTANCE_LEASE_SINGLETON_ID`), restricting the deployment to a single active mutating process. |
| **Max Active Uploads per S3 Client** | **50** | Single `S3Client` singleton instance in `S3StorageProvider.js:68–88`. |

## 2. Ingress Throttling vs Transport Pool

1. **`submissionLimiter`**: Express rate limiter enforces 50 submissions per IP per hour per form. This throttles brute-force submission traffic from a single origin, but does not bound instantaneous concurrent arrivals from distributed clients.
2. **`maxSockets: 50`**: Enforces a strict on-the-wire network ceiling. Exactly 50 sockets can actively stream to S3 simultaneously per mutating process.
3. **Queueing Behavior**: When $R > 50$ concurrent requests arrive, requests $1 \dots 50$ obtain sockets and stream data. Requests $51 \dots R$ wait in Node's internal `agent.requests` queue.
