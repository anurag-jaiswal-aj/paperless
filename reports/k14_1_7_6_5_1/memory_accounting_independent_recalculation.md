# Memory Accounting Independent Recalculation

- **Container-Level Model:** `500.00 MiB` (`shmem` tmpfs, Configuration-derived) + `180.00 MiB` (`anon` RSS, Analytical estimate) + `15.00 MiB` (`slab` kmem, Analytical estimate) = **`695.00 MiB`** $\le$ `1024.00 MiB` (`329.00 MiB` headroom).
- **No Double-Counting:** Stream buffers (`2.34 MiB`) and queue waiters (`0.05 MiB`) are inside `180.00 MiB` RSS.
- **Tmpfs Headroom:** `768 MiB - 500 MiB = 268 MiB` (`34.90%`) covers tmpfs metadata/inodes.
