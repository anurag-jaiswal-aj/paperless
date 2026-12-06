# Parallel Contention Reproduction

- `server/src/controllers/quiescenceDisconnectDrain.test.js`: Failed 1/11 (`Scenario 2`, `await sleep(300)`) in the 21-file parallel run (`84.85s`), then **passed 11/11** in `9.08s` in isolation.
- `server/src/controllers/minioIntegration.test.js`: Failed 2/17 in full parallel run, then **passed 17/17** in isolation.
- `server/src/controllers/storageLifecycleMinioE2E.test.js`: `TS-E2E-SJ-03` and `TS-E2E-REC-03` failed in full parallel run, then **passed** in isolation.
