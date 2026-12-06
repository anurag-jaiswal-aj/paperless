# Cross-Agent Discrepancy Register

1. **Queue Max 500 vs Documented 50 (Agent A):** `MAX_QUEUE = 500` is technically valid (Multer is gated) but outside the documented `50`-waiter profile in `docs/deployment/resource-requirements.md`.
2. **Broader Suite Numbers (Agent D):** K.14.1.7.6.5 reported `1,393 / 57 / 29` whereas actual `npx vitest run` has `2,141 tests / 97 files` (`81 passed | 16 failed`). All 16 failed files are environmental/parallel-contention failures.
3. **Report Path Link Typo:** K.14.1.7.6.5 final message linked `reports/k14_1_7_6_5/` to `reports/k14_1_7_6_4_1/`, but all 24 files are in `reports/k14_1_7_6_5/`.
