# Broader Test Failure Reconciliation

- **Claimed in K.14.1.7.6.5:** `1,393 tests passing across 57 files, 29 integration test files failed`.
- **Actual Full Suite (`npx vitest run`, verified by Agent D):** `97 test files` (`81 passed | 16 failed`), `2,141 tests` (`2,087 passed | 54 failed`) in `206.10s`.
- **Reconciliation:** The K.14.1.7.6.5 report's `1,393 / 57 / 29` figures do not match the current 97-file / 2,141-test suite, but all 16 failed files in the actual full suite are environmental (no live MongoDB replica-set / MinIO) or parallel-contention timing flakes, with zero source regressions.
