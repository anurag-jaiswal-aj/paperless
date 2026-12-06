# Queue Capacity Resource Analysis

- **Configured Bounds:** `DEFAULT_QUEUE = 50`, `MIN_QUEUE = 0`, `MAX_QUEUE = 500` (`uploadAdmissionService.js:127-129`).
- **Documented Profile:** `docs/deployment/resource-requirements.md` budgets `50` queued requests.
- **500-Waiter Exposure:**
  - Linked-list `WaiterNode` + `Promise` + `AbortController` + timer: ~0.5–1 MiB.
  - Suspended HTTP request contexts (`IncomingMessage`, `ServerResponse`, `net.Socket`): ~10–25 MiB RSS.
  - Kernel TCP receive buffers (`sk_buff`): tens of MiB `kmem` under unconsumed multipart bodies.
- **Classification:** Technically valid (does not exhaust `/tmp` tmpfs because `uploadAdmissionGate` precedes Multer), but **outside the documented 50-waiter resource profile** (non-blocking observation).
