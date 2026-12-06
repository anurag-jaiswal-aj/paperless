# 05 — CI Backend Coverage

- `.github/workflows/ci.yml` runs `npm run test:client` (`14 files, 162/162`) and the 4-suite backend/reconciliation regression (`4 files, 252/252`).
- Legacy spec-drift quiescence suites and live-MinIO suites are excluded from the CI critical path.
