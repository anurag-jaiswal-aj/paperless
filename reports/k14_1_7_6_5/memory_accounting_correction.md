# Memory Accounting Correction

## Container-Level Model (No Double-Counting)
$$M_{\text{cgroup}} = M_{\text{anon}} + M_{\text{shmem}} + M_{\text{slab}} = 180.00\text{ MiB} + 500.00\text{ MiB} + 15.00\text{ MiB} = 695.00\text{ MiB}$$
- **Configured Limit:** `1024.00 MiB` (`1024m`)
- **Headroom:** `329.00 MiB` (`32.13%`)
- **Correction:** Stream buffers (`2.34 MiB`) and queue waiters (`0.05 MiB`) are already included in `180.00 MiB` process RSS and are not added a second time.

## Process-Level Model (Included in ~180 MiB RSS)
- V8 Heap (old + new space): ~80–120 MiB (Estimated, capped by `--max-old-space-size=256`)
- External Memory & ArrayBuffers: ~5–15 MiB (Estimated)
- Active S3 Stream Buffers ($10 \times 240\text{ KiB}$): 2.34 MiB (Derived)
- Admission Queue Waiters ($50 \times 1\text{ KiB}$): 0.05 MiB (Derived)
- HTTP/TLS & Native RSS: ~45–80 MiB (Estimated)
