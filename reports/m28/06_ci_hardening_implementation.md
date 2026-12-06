# M28 CI Hardening Implementation

- **`.github/workflows/ci.yml`:** Added `npm run format:check` to `lint-and-build`, preserved `permissions: contents: read`, `persist-credentials: false`, Node 20/22 matrix, `npm ci`, `lint`, `build:client`, `test:client`, and `test:server`. Added unresolved SHA-pinning note on `actions/checkout@v4` and `actions/setup-node@v4`.
- **`.github/workflows/dependency-audit.yml`:** Added scheduled weekly (`0 6 * * 1`) + `workflow_dispatch` read-only `npm audit --audit-level=high` workflow (`permissions: contents: read`, `persist-credentials: false`).
- **`docs/TESTING.md`:** Documented `npm run format:check`, CI gates, `dependency-audit.yml`, and unresolved SHA-pinning note.
