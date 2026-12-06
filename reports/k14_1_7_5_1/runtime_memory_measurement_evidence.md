# Phase 2D.1K.14.1.7.5.1: Deliverable 12 — Runtime Memory Measurement Evidence

## 1. Test Methodology

To empirically evaluate the memory footprint of `normalizePayload()` under controlled conditions without mutating any production code or test fixtures, a synthetic stream measurement harness was executed:
- **Harness**: Scratch script using native Node.js `Readable` streams generating deterministic chunks (64 KB).
- **Runtime**: Node.js `v24.10.0` with `--expose-gc`.
- **Garbage Collection**: Explicit `global.gc()` between trials.
- **Metrics Collected**: `process.memoryUsage()` measuring `heapUsed`, `arrayBuffers`, `external`, and `rss`.

---

## 2. Empirical Measurement Results

```
=== MEMORY MEASUREMENT ON normalizePayload() ===

--- Trial: 1 MB Stream ---
Result Buffer Length: 1.00 MB
Result Hash: 4e29ad18ab9f42d7...
Heap Used Delta: 0.16 MB
ArrayBuffers Delta: 2.00 MB
External Delta: 2.00 MB
RSS Delta: 0.14 MB
Total RSS Post: 101.28 MB

--- Trial: 5 MB Stream ---
Result Buffer Length: 5.00 MB
Result Hash: dbbe5517996826bd...
Heap Used Delta: -0.14 MB
ArrayBuffers Delta: 10.00 MB
External Delta: 8.00 MB
RSS Delta: 6.95 MB
Total RSS Post: 108.25 MB

--- Trial: 10 MB Stream ---
Result Buffer Length: 10.00 MB
Result Hash: eb6183addde05c21...
Heap Used Delta: 0.32 MB
ArrayBuffers Delta: 11.81 MB
External Delta: 10.00 MB
RSS Delta: 15.06 MB
Total RSS Post: 123.31 MB

--- Trial: 25 MB Stream ---
Result Buffer Length: 25.00 MB
Result Hash: 285f1e531d8e7602...
Heap Used Delta: 0.84 MB
ArrayBuffers Delta: 50.00 MB
External Delta: 30.00 MB
RSS Delta: 40.30 MB
Total RSS Post: 163.61 MB
```

---

## 3. Analysis of Empirical Evidence

1. **Direct Proof of Whole-File Buffering**:
   For every trial of size $S$, `result.buffer.length` equals $S$. The entire stream is materialized in memory.
2. **Double-Allocation Peak ($2 \times S$)**:
   In the 25 MB trial, `ArrayBuffers Delta` peaked at exactly **50.00 MB** ($2 \times 25\text{ MB}$).
   This occurs because during `Buffer.concat(chunks)`, the array of individual chunk buffers (25 MB) and the concatenated destination buffer (25 MB) reside in Node.js external memory simultaneously.
3. **Linear Scaling $\mathcal{O}(S)$**:
   Process RSS increased from 101.28 MB to 163.61 MB (+62.33 MB), scaling linearly with file size rather than being bounded by stream chunk size (64 KB).
4. **Conclusion**:
   The runtime empirical data definitively refutes any claim of genuine bounded-memory streaming.
