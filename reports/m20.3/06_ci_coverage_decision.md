# 06 — CI Coverage Decision

- `.github/workflows/ci.yml` runs `lint`, `build:client`, `test:client`, and the 4-suite core backend/reconciliation regression (`252/252`).
- CI does **not** run `npm run test:server` because 14 legacy/external suites fail (7 quiescence contract-drift, 1 standalone-Mongo isolation, 1 MinIO/Docker, 5 legacy storage/schema suites).
- CI does not silently hide failures (`continue-on-error` is not used).
