# Phase 2D.1K.14.1.7.6.1: Deliverable 10 — Memory Boundedness & Concurrency Analysis

## 1. Per-Upload Bounded Memory Derivation

The active heap buffer allocated to an individual upload stream is mathematically bounded by the configured high-water marks of each pipeline stage:
- $H_{\text{source}} = 64\text{ KiB}$ (`fs.createReadStream` default)
- $H_{\text{transform\_w}} = 64\text{ KiB}$ (`HashingByteCounterTransform` writable buffer)
- $H_{\text{transform\_r}} = 64\text{ KiB}$ (`HashingByteCounterTransform` readable buffer)
- $H_{\text{http}} = 16\text{ KiB}$ (`http.ClientRequest` writable buffer)
- $H_{\text{socket}} = 16\text{ KiB}$ (`net.Socket` / TLS record buffer)
- $\Delta_{\text{hash}} \approx 32\text{ bytes}$ (OpenSSL internal SHA-256 state)

$$\text{Max In-Flight Payload Memory} \le 64 + 64 + 64 + 16 + 16 = 224\text{ KiB} \le 256\text{ KiB}$$

Memory consumption is $O(1)$ relative to total file size $S$. Whether the file is 1 MB or 5 GB, resident buffer memory remains under 256 KiB.

## 2. Concurrency Bounds & System Scalability

1. **Per-Request Serialization**: In `responseController.js:634`, files attached to a single submission are processed strictly sequentially (`for (const item of filesToUpload)`), ensuring $N = 1$ active upload stream per submission request.
2. **Process Socket Limit**: S3 HTTP client manages connection pooling via `@smithy/node-http-handler` with `maxSockets = 50`.
3. **Worst-Case Process Heap Footprint**:
   $$\text{Max Active Payload Heap} = 50 \times 256\text{ KiB} \approx 12.5\text{ MiB}$$
4. **Comparison with K.14.1.7.5 Buffering**:
   - In K.14.1.7.5: 50 concurrent 10 MB uploads required $> 1\text{ GB}$ of RAM, risking process crash.
   - In K.14.1.7.6: 50 concurrent uploads require $\le 12.5\text{ MB}$ of RAM, achieving a **98.8% reduction in peak buffer memory**.

## 3. Memory Classification

**`CLASSIFICATION: Category A — Genuine bounded-memory streaming`**
- The actual transport path is incremental.
- Downstream backpressure stops upstream source consumption.
- Memory scaling is $O(1)$ per stream and $O(C \times H)$ across concurrent uploads.
