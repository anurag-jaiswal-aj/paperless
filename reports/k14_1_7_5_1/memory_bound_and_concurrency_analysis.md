# Phase 2D.1K.14.1.7.5.1: Deliverable 7 — Memory Bound & Concurrency Analysis

## 1. Application-Level Enforced Limits

The memory footprint of uploads is bounded exclusively at the HTTP ingress layer, not inside `StorageService.normalizePayload()`:

1. **Per-File Ingress Ceiling**:
   In [server/src/routes/responseRoutes.js:220-221](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L220-L221):
   `maxUploadFileSize = process.env.MAX_FILE_SIZE ? parseInt(...) : 5 * 1024 * 1024;` (Default: 5 MB).
   Enforced by Multer: `limits.fileSize: maxUploadFileSize`.
   Re-verified in [server/src/controllers/responseController.js:450-455](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L450-L455):
   `if (file.size > maxSizeBytes) return res.status(400)`.

2. **Per-Request File Count Ceiling**:
   In [server/src/routes/responseRoutes.js:222-224](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L222-L224):
   `maxUploadFiles = process.env.MAX_UPLOAD_FILES ? parseInt(...) : 10;` (Default: 10 files).

3. **Sequential Staging Loop in `submitResponse`**:
   In [server/src/controllers/responseController.js:634-694](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L634-L694):
   The loop `for (const item of filesToUpload)` uploads files to staging **sequentially**.
   Only one file payload buffer is held by `StorageService.uploadFile()` at any point in time per request.
   Once `uploadFile()` resolves, its local `buffer` is unreferenced and becomes eligible for V8 garbage collection.

---

## 2. Absence of Enforced Bounds in `StorageService.js`

In [server/src/services/StorageService.js:27-42](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L27-L42):
- `normalizePayload()` has **no internal byte limit, high-water mark, or truncation guard**.
- If a caller outside `responseController.js` (such as an internal batch job, migration script, or external service) passes a large stream (e.g. 1 GB), `normalizePayload()` will accumulate all chunks until process OOM.
- **Vulnerability / Architectural Limitation**: Memory safety is dependent on the HTTP controller's Multer gate, rather than an enforced defense-in-depth boundary within `StorageService`.

---

## 3. Concurrency Memory Scaling Formulation

Let:
- $M = \text{maxUploadFileSize}$ (Default 5 MB).
- $C = \text{Number of concurrent HTTP requests executing } \texttt{submitResponse}$.

Because each request processes files sequentially, active buffered memory across the Node.js process is:
$$\text{Memory}_{\text{active\_uploads}} \le C \times M$$
Transiently during `Buffer.concat()`:
$$\text{Memory}_{\text{transient\_concat}} \le C \times 2M$$

For example:
- At $C = 20$ concurrent requests with $M = 5\text{ MB}$, active memory is $\sim 100\text{ MB}$ (transiently $200\text{ MB}$).
- At $C = 100$ concurrent requests with $M = 10\text{ MB}$, active memory is $\sim 1\text{ GB}$ (transiently $2\text{ GB}$), which threatens default 32-bit/container Node.js memory limits ($\sim 1.4\text{ GB}$).
- Because memory scales with file size rather than stream chunk size ($64\text{ KB}$), this architecture cannot be classified as genuine bounded-memory streaming (Category A).
