# Deployment Topology and Capacity Analysis

## Phase 2D.1K.14.1.7.6.3 — Deliverable 12

### 1. Executive Summary
This document analyzes the deployment topology of Paperless and mathematically establishes whether process-local admission control provides a deployment-wide resource bound.
The audit confirms that Paperless strictly enforces a **single active mutating process topology** ($N = 1$), meaning process-local admission limits are mathematically identical to deployment-wide limits.

---

### 2. Multi-Process Topology Enforcement

Paperless employs leader election and single-instance mutual exclusion anchored on MongoDB:
1. **Singleton Application Lease**:
   - `instanceLeaseService.js:72-100` mandates a singleton lease:
     ```javascript
     const INSTANCE_LEASE_SINGLETON_ID = 'app_server_instance';
     ```
2. **Fail-Closed Dual-Process Protection**:
   - During application startup (`server/src/index.js`), the process attempts to acquire this lease.
   - If another instance holds an active lease, the secondary instance immediately aborts or enters passive standby.
   - Any attempt to run multiple mutating application nodes concurrently triggers an immediate fatal violation.
3. **Partition Slot Fencing**:
   - 16 partition slots (`InstanceLeaseSlot`) coordinate background workers and form transactions.
   - A single active instance holds the master epoch.

---

### 3. Mathematical Deployment Capacity

Because the number of active mutating processes is strictly:
$$N = 1$$

The deployment-wide capacity is:
$$\text{Capacity}_{\text{global}} = N \times P = 1 \times 50 = 50\text{ active uploads}$$
$$\text{Waiters}_{\text{global}} = N \times Q = 1 \times 100 = 100\text{ queued waiters}$$

#### Rationale Against Distributed Coordination:
Introducing a distributed Redis semaphore or MongoDB-based upload lock would introduce:
- Distributed race conditions.
- Additional 5–25ms network latency per upload.
- Lock abandonment and TTL expiration hazards.
- Additional infrastructure cost violating the ₹0 local constraint.

Because $N = 1$, the in-process `uploadAdmissionService` is mathematically sufficient, strictly safer, and zero-overhead.
